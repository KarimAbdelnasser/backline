/**
 * Backline tests — no external Postgres needed: PGlite (real Postgres in
 * WASM) is injected through setDb(), so production SQL runs verbatim,
 * including the FOR UPDATE SKIP LOCKED job claim. HTTP tests hit a real
 * Express server on an ephemeral port; the webhook test stands up a local
 * receiver and verifies the HMAC signature the way a customer would.
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../src/app';
import { db, migrate, setDb, type Db } from '../src/db';
import { claimJobs, enqueueJob } from '../src/modules/queues';
import { seedDemo, DEMO_API_KEY, DEMO_EMAIL, DEMO_PASSWORD } from '../src/seed';
import { verifySignature } from '../src/util';
import { workerTick } from '../src/worker';

let base = '';
let server: http.Server;
let workspaceId = '';
let token = '';

async function api(path: string, init: RequestInit = {}): Promise<{ status: number; json: any; headers: Headers }> {
  const res = await fetch(base + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers || {}) },
  });
  return { status: res.status, json: await res.json().catch(() => ({})), headers: res.headers };
}
const jwt = () => ({ authorization: `Bearer ${token}` });
const apiKey = (key = DEMO_API_KEY) => ({ 'x-api-key': key });

before(async () => {
  const pg = new PGlite();
  const adapter: Db = {
    query: async (text, params) => {
      const r = await pg.query(text, params as unknown[]);
      return { rows: r.rows as never[], rowCount: (r as { affectedRows?: number }).affectedRows ?? r.rows.length };
    },
  };
  setDb(adapter);
  await migrate();
  workspaceId = (await seedDemo()).workspaceId;

  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const login = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: DEMO_EMAIL, password: DEMO_PASSWORD }),
  });
  assert.equal(login.status, 200);
  token = login.json.token;
});

after(() => server?.close());

test('health + demo login + overview shape', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.status, 'ok');

  const overview = await api('/api/overview', { headers: jwt() });
  assert.equal(overview.status, 200);
  for (const k of ['requests', 'jobs', 'deliveries', 'charges']) {
    assert.equal(typeof overview.json.usage[k], 'number', `usage.${k}`);
  }
  assert.equal(overview.json.series.length, 14);
  assert.ok(overview.json.quotas.monthlyQuota > 0);
});

test('signup creates a workspace; duplicate email conflicts; bad login is 401', async () => {
  const email = `dev-${Date.now()}@example.com`;
  const signup = await api('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'password123', name: 'Test Dev' }),
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.json.token && signup.json.user.id && signup.json.workspace.id);

  const dup = await api('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'password123', name: 'Test Dev' }),
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error.code, 'conflict');

  const bad = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'wrong-password' }),
  });
  assert.equal(bad.status, 401);
});

test('idempotency: same Idempotency-Key returns the same charge, charged once', async () => {
  const init: RequestInit = {
    method: 'POST',
    headers: { ...apiKey(), 'idempotency-key': 'test-idem-1' },
    body: JSON.stringify({ amount: 4200, currency: 'usd', customer: 'cus_test' }),
  };
  const first = await api('/v1/charges', init);
  const second = await api('/v1/charges', init);
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(second.json.deduplicated, true);
  assert.equal(first.json.charge.id, second.json.charge.id);

  const rows = await db().query<{ n: number }>(
    `select count(*)::int as n from charges where workspace_id=$1 and idempotency_key='test-idem-1'`,
    [workspaceId],
  );
  assert.equal(rows.rows[0].n, 1);
});

test('rate limit: exceeding the per-minute limit returns 429 with Retry-After', async () => {
  const created = await api('/api/keys', {
    method: 'POST',
    headers: jwt(),
    body: JSON.stringify({ name: 'tiny-limit', rateLimit: 2, monthlyQuota: 1000 }),
  });
  assert.equal(created.status, 201);
  const secret = created.json.key.secret;
  assert.ok(secret.startsWith('bk_live_'));

  const call = () =>
    api('/v1/jobs', {
      method: 'POST',
      headers: apiKey(secret),
      body: JSON.stringify({ queue: 'default', type: 'noop', payload: {} }),
    });
  assert.equal((await call()).status, 201);
  assert.equal((await call()).status, 201);
  const limited = await call();
  assert.equal(limited.status, 429);
  assert.equal(limited.json.error.code, 'rate_limited');
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);

  // Revoked keys stop working immediately.
  const del = await api(`/api/keys/${created.json.key.id}`, { method: 'DELETE', headers: jwt() });
  assert.equal(del.status, 200);
  assert.equal((await call()).status, 401);
});

test('lease exclusivity: two concurrent claims, exactly one wins the job', async () => {
  const job = await enqueueJob({ workspaceId, queue: 'lease-test', type: 'noop', payload: {} });
  const [a, b] = await Promise.all([claimJobs(50, 'worker-a'), claimJobs(50, 'worker-b')]);
  const winners = [...a, ...b].filter((j) => j.id === job.id);
  assert.equal(winners.length, 1, 'job must be claimed by exactly one worker');
  assert.equal(winners[0].status, 'running');
  assert.ok(winners[0].lease_expires_at);
  // A third claim while the lease is valid gets nothing for this job.
  const c = await claimJobs(50, 'worker-c');
  assert.equal(c.filter((j) => j.id === job.id).length, 0);
});

test('cross-module flow: charge -> payment.succeeded -> job -> signed webhook delivery', async () => {
  // Local receiver that records the raw body + signature header.
  const received: { body: string; signature: string; event: string }[] = [];
  const receiver = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      received.push({
        body: raw,
        signature: String(req.headers['x-backline-signature'] || ''),
        event: String(req.headers['x-backline-event'] || ''),
      });
      res.writeHead(200).end('ok');
    });
  });
  await new Promise<void>((r) => receiver.listen(0, r));
  const port = (receiver.address() as { port: number }).port;

  try {
    const sub = await api('/api/subscribers', {
      method: 'POST',
      headers: jwt(),
      body: JSON.stringify({
        name: 'test receiver',
        url: `http://127.0.0.1:${port}/hook`,
        events: ['payment.succeeded'],
      }),
    });
    assert.equal(sub.status, 201);
    const secret = sub.json.subscriber.secret;

    const charge = await api('/v1/charges', {
      method: 'POST',
      headers: { ...apiKey(), 'idempotency-key': 'test-flow-1' },
      body: JSON.stringify({ amount: 9900, currency: 'usd', customer: 'cus_flow' }),
    });
    assert.equal(charge.status, 201);

    // The charge must have produced an event, a dispatch job and deliveries.
    const events = await db().query<{ id: string }>(
      `select id from events where workspace_id=$1 and type='payment.succeeded'
        and payload->>'chargeId'=$2`,
      [workspaceId, charge.json.charge.id],
    );
    assert.equal(events.rows.length, 1);
    const jobs = await db().query<{ n: number }>(
      `select count(*)::int as n from jobs where workspace_id=$1 and type='webhook.dispatch'
        and payload->>'eventId'=$2`,
      [workspaceId, events.rows[0].id],
    );
    assert.equal(jobs.rows[0].n, 1);

    // Run the worker: it claims the dispatch job and delivers, signed.
    await workerTick(50);
    const hit = received.find((r) => r.event === 'payment.succeeded');
    assert.ok(hit, 'receiver should get the payment.succeeded webhook');
    assert.ok(verifySignature(secret, hit.body, hit.signature), 'signature must verify');
    assert.equal(verifySignature(secret, hit.body + 'tampered', hit.signature), false);
    const payload = JSON.parse(hit.body);
    assert.equal(payload.data.chargeId, charge.json.charge.id);
    assert.equal(payload.data.amount, 9900);

    const deliveries = await api('/api/deliveries', { headers: jwt() });
    const mine = deliveries.json.deliveries.find(
      (d: any) => d.eventId === events.rows[0].id && d.subscriberName === 'test receiver',
    );
    assert.equal(mine.status, 'delivered');
    assert.equal(mine.lastStatus, 200);
  } finally {
    receiver.close();
  }
});

test('refund cap: refunds cannot exceed the charge amount', async () => {
  const charge = await api('/v1/charges', {
    method: 'POST',
    headers: { ...apiKey(), 'idempotency-key': 'test-refund-1' },
    body: JSON.stringify({ amount: 3000, currency: 'usd', customer: 'cus_refund' }),
  });
  const id = charge.json.charge.id;

  const partial = await api(`/api/payments/charges/${id}/refund`, {
    method: 'POST', headers: jwt(), body: JSON.stringify({ amount: 2000 }),
  });
  assert.equal(partial.status, 201);
  assert.equal(partial.json.charge.status, 'partially_refunded');
  assert.equal(partial.json.charge.refundedAmount, 2000);

  const over = await api(`/api/payments/charges/${id}/refund`, {
    method: 'POST', headers: jwt(), body: JSON.stringify({ amount: 1001 }),
  });
  assert.equal(over.status, 422);
  assert.equal(over.json.error.code, 'refund_exceeds_charge');

  const rest = await api(`/api/payments/charges/${id}/refund`, {
    method: 'POST', headers: jwt(), body: JSON.stringify({ amount: 1000 }),
  });
  assert.equal(rest.status, 201);
  assert.equal(rest.json.charge.status, 'refunded');
});

test('reconciliation is clean and console lists respond', async () => {
  const recon = await api('/api/payments/reconciliation', { headers: jwt() });
  assert.equal(recon.status, 200);
  assert.equal(recon.json.ok, true, JSON.stringify(recon.json.mismatches));
  assert.ok(recon.json.checked >= 6);

  for (const path of ['/api/keys', '/api/queues', '/api/subscribers', '/api/deliveries', '/api/payments/charges', '/api/logs']) {
    const r = await api(path, { headers: jwt() });
    assert.equal(r.status, 200, path);
  }
  const queues = await api('/api/queues', { headers: jwt() });
  const dead = queues.json.queues.find((q: any) => q.name === 'reports');
  assert.ok(dead.counts.dead >= 1, 'seeded dead-letter job should show in queue counts');

  const noAuth = await api('/api/overview');
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.json.error.code, 'unauthorized');
});

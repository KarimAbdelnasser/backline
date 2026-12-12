import { hashPassword } from './auth';
import { db } from './db';
import { audit } from './metering';
import { createApiKey } from './modules/keys';
import { ensureQueue } from './modules/queues';
import { rid } from './util';

/**
 * Demo seed: one workspace with a known login, a fixed demo API key, queues
 * and jobs in every state, subscribers, deliveries, charges (with matching
 * provider rows so reconciliation is clean) and 14 days of usage history so
 * the console overview has a real series on first load.
 *
 * Demo credentials — local/demo only, rotate or delete before real use:
 *   demo@backline.dev / demo1234
 *   API key: bk_live_demo0000000000000000000001
 */
export const DEMO_EMAIL = 'demo@backline.dev';
export const DEMO_PASSWORD = 'demo1234';
export const DEMO_API_KEY = 'bk_live_demo0000000000000000000001';

const daysAgo = (d: number, hours = 0) => new Date(Date.now() - d * 86_400_000 - hours * 3600_000);

export async function isEmpty(): Promise<boolean> {
  const r = await db().query<{ n: number }>('select count(*)::int as n from workspaces');
  return r.rows[0].n === 0;
}

export async function seedDemo(): Promise<{ workspaceId: string; apiKey: string }> {
  const existing = await db().query<{ workspace_id: string }>(
    'select workspace_id from users where email=$1',
    [DEMO_EMAIL],
  );
  if (existing.rows[0]) return { workspaceId: existing.rows[0].workspace_id, apiKey: DEMO_API_KEY };

  const ws = rid('ws');
  await db().query(`insert into workspaces (id, name, plan) values ($1,'Northwind Labs','growth')`, [ws]);
  await db().query(
    `insert into users (id, workspace_id, name, email, password_hash) values ($1,$2,'Demo User',$3,$4)`,
    [rid('usr'), ws, DEMO_EMAIL, hashPassword(DEMO_PASSWORD)],
  );
  await createApiKey(ws, 'Production', 120, 100_000, DEMO_API_KEY);
  await createApiKey(ws, 'Mobile app', 30, 20_000);

  const queues: Record<string, string> = {};
  for (const name of ['default', 'emails', 'reports', 'webhooks']) {
    queues[name] = (await ensureQueue(ws, name)).id;
  }

  const job = async (
    queue: string, type: string, payload: Record<string, unknown>,
    status: string, attempts: number, created: Date, lastError: string | null = null,
  ) => {
    await db().query(
      `insert into jobs (id, workspace_id, queue_id, queue_name, type, payload, status, attempts,
         max_attempts, next_attempt_at, last_error, result, created_at, updated_at, finished_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,5,$9,$10,$11,$12,$12,$13)`,
      [
        rid('job'), ws, queues[queue], queue, type, JSON.stringify(payload), status, attempts,
        status === 'retrying' ? new Date(Date.now() + 30_000).toISOString() : created.toISOString(),
        lastError,
        status === 'succeeded' ? JSON.stringify({ ok: true }) : null,
        created.toISOString(),
        status === 'succeeded' || status === 'dead' ? created.toISOString() : null,
      ],
    );
  };
  await job('emails', 'email.send', { to: 'sam@northwind.demo', template: 'welcome' }, 'succeeded', 1, daysAgo(0, 5));
  await job('emails', 'email.send', { to: 'ops@northwind.demo', template: 'digest', fail_times: 1 }, 'queued', 0, daysAgo(0, 0));
  await job('reports', 'report.generate', { report: 'monthly-revenue', fail: true }, 'dead', 5, daysAgo(1, 2), 'upstream report service returned 503');
  await job('reports', 'report.generate', { report: 'churn-cohort' }, 'retrying', 2, daysAgo(0, 1), 'upstream report service returned 503');
  await job('default', 'image.resize', { asset: 'hero.png', width: 1200 }, 'succeeded', 1, daysAgo(0, 3));
  await job('default', 'noop', { note: 'health check' }, 'queued', 0, daysAgo(0, 0));

  const sub = async (name: string, url: string, events: string[]) => {
    const id = rid('sub');
    await db().query(
      `insert into subscribers (id, workspace_id, name, url, secret, events) values ($1,$2,$3,$4,$5,$6)`,
      [id, ws, name, url, 'whsec_' + rid('s').slice(2), JSON.stringify(events)],
    );
    return id;
  };
  const billing = await sub('Billing service', 'https://example.com/hooks/billing', ['payment.*']);
  const crm = await sub('CRM sync', 'https://example.com/hooks/crm', ['*']);
  await sub('Analytics (paused demo)', 'https://example.com/hooks/analytics', ['payment.succeeded']);

  // Charges + provider rows + events + deliveries, consistent for reconciliation.
  const chargeSpecs = [
    { amount: 4900, customer: 'cus_ada', days: 0, refunded: 0 },
    { amount: 12900, customer: 'cus_grace', days: 1, refunded: 0 },
    { amount: 2500, customer: 'cus_linus', days: 2, refunded: 2500 },
    { amount: 9900, customer: 'cus_margaret', days: 4, refunded: 2000 },
    { amount: 15000, customer: 'cus_alan', days: 6, refunded: 0 },
    { amount: 7900, customer: 'cus_edsger', days: 9, refunded: 0 },
  ];
  for (const spec of chargeSpecs) {
    const chargeId = rid('pi');
    const providerId = rid('ch');
    const status = spec.refunded === 0 ? 'succeeded' : spec.refunded >= spec.amount ? 'refunded' : 'partially_refunded';
    const created = daysAgo(spec.days, 4);
    await db().query(
      `insert into charges (id, workspace_id, amount, currency, customer, status, refunded_amount, idempotency_key, provider_id, created_at)
       values ($1,$2,$3,'usd',$4,$5,$6,$7,$8,$9)`,
      [chargeId, ws, spec.amount, spec.customer, status, spec.refunded, `seed-${chargeId}`, providerId, created.toISOString()],
    );
    await db().query(
      `insert into provider_charges (id, workspace_id, charge_id, amount, refunded_amount, state, created_at)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [providerId, ws, chargeId, spec.amount, spec.refunded, status, created.toISOString()],
    );
    if (spec.refunded > 0) {
      await db().query(
        `insert into refunds (id, workspace_id, charge_id, amount, created_at) values ($1,$2,$3,$4,$5)`,
        [rid('re'), ws, chargeId, spec.refunded, created.toISOString()],
      );
    }
    const eventId = rid('evt');
    await db().query(
      `insert into events (id, workspace_id, type, payload, created_at) values ($1,$2,'payment.succeeded',$3,$4)`,
      [eventId, ws, JSON.stringify({ chargeId, amount: spec.amount, currency: 'usd', customer: spec.customer, status: 'succeeded' }), created.toISOString()],
    );
    for (const subscriberId of [billing, crm]) {
      await db().query(
        `insert into deliveries (id, workspace_id, event_id, subscriber_id, status, attempts, last_status, created_at, updated_at, delivered_at)
         values ($1,$2,$3,$4,'delivered',1,200,$5,$5,$5)`,
        [rid('dlv'), ws, eventId, subscriberId, created.toISOString()],
      );
    }
  }

  // 14 days of usage history (deterministic-ish wave, no randomness surprises).
  for (let d = 13; d >= 0; d--) {
    const day = daysAgo(d).toISOString().slice(0, 10);
    const wave = 1 + 0.45 * Math.sin(d * 1.3);
    const rows: [string, number][] = [
      ['requests', Math.round(820 * wave)],
      ['jobs', Math.round(140 * wave)],
      ['deliveries', Math.round(96 * wave)],
      ['charges', Math.round(18 * wave)],
    ];
    for (const [module, count] of rows) {
      await db().query(
        `insert into usage_daily (workspace_id, day, module, count) values ($1,$2,$3,$4)
         on conflict (workspace_id, day, module) do update set count = excluded.count`,
        [ws, day, module, count],
      );
    }
  }

  await audit(ws, 'system', 'workspace.seeded', { demo: true });
  await audit(ws, DEMO_EMAIL, 'key.created', { name: 'Production' });
  return { workspaceId: ws, apiKey: DEMO_API_KEY };
}

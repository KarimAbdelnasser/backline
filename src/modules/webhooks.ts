import crypto from 'node:crypto';
import { Router } from 'express';
import { requireUser } from '../auth';
import { config } from '../config';
import { db } from '../db';
import { badRequest, h, notFound } from '../errors';
import { audit, meter } from '../metering';
import { backoffSeconds, clampInt, iso, rid, signPayload } from '../util';
import { body, optObject, optString, reqString } from '../validate';
import { enqueueJob } from './queues';

/**
 * Webhook fan-out — core reused from notify: one publish writes the event and
 * one delivery row per matching subscriber; each delivery is POSTed with an
 * HMAC signature (X-Backline-Signature), retried with exponential backoff and
 * dead-lettered after max_attempts.
 *
 * Cross-module wiring: publishing also enqueues a `webhook.dispatch` job, so
 * delivery rides the same durable queue (leases, backoff, DLQ) as user jobs.
 * The worker additionally sweeps due deliveries directly for retries.
 */
export interface SubscriberRow {
  id: string;
  workspace_id: string;
  name: string;
  url: string;
  secret: string;
  events: string[];
  active: boolean;
  created_at: Date;
}

export interface DeliveryRow {
  id: string;
  workspace_id: string;
  event_id: string;
  subscriber_id: string;
  status: 'pending' | 'sending' | 'delivered' | 'retrying' | 'dead';
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
  last_status: number | null;
  last_error: string | null;
  signature: string | null;
  created_at: Date;
  updated_at: Date;
  delivered_at: Date | null;
  // joined fields (console listing)
  event_type?: string;
  subscriber_name?: string;
  subscriber_url?: string;
}

export const publicSubscriber = (s: SubscriberRow) => ({
  id: s.id,
  name: s.name,
  url: s.url,
  secret: s.secret,
  events: s.events,
  active: s.active,
  status: s.active ? 'active' : 'disabled',
  createdAt: iso(s.created_at),
  created_at: iso(s.created_at),
});

export const publicDelivery = (d: DeliveryRow) => ({
  id: d.id,
  eventId: d.event_id,
  eventType: d.event_type ?? null,
  subscriberId: d.subscriber_id,
  subscriberName: d.subscriber_name ?? null,
  subscriberUrl: d.subscriber_url ?? null,
  status: d.status,
  attempts: d.attempts,
  maxAttempts: d.max_attempts,
  nextAttemptAt: iso(d.next_attempt_at),
  lastStatus: d.last_status,
  lastError: d.last_error,
  signature: d.signature,
  event: d.event_type ?? null,
  url: d.subscriber_url ?? null,
  status_code: d.last_status,
  attempt: d.attempts,
  createdAt: iso(d.created_at),
  created_at: iso(d.created_at),
  deliveredAt: iso(d.delivered_at),
});

/** Does a subscriber's event filter match this event type? Supports "*", exact, "payment.*". */
export function matchesEvent(filter: string[], type: string): boolean {
  if (!filter || filter.length === 0) return true;
  return filter.some((f) => f === '*' || f === type || (f.endsWith('.*') && type.startsWith(f.slice(0, -1))));
}

export interface PublishedEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  deliveries: number;
  jobId: string;
}

/**
 * Publish an event: persist it, fan out one delivery per matching active
 * subscriber, and enqueue the dispatch job that performs the deliveries.
 */
export async function publishEvent(
  workspaceId: string,
  type: string,
  payload: Record<string, unknown>,
): Promise<PublishedEvent> {
  const eventId = rid('evt');
  await db().query(
    `insert into events (id, workspace_id, type, payload) values ($1,$2,$3,$4)`,
    [eventId, workspaceId, type, JSON.stringify(payload)],
  );
  const subs = await db().query<SubscriberRow>(
    `select * from subscribers where workspace_id=$1 and active=true`,
    [workspaceId],
  );
  let deliveries = 0;
  for (const sub of subs.rows) {
    if (!matchesEvent(sub.events, type)) continue;
    await db().query(
      `insert into deliveries (id, workspace_id, event_id, subscriber_id) values ($1,$2,$3,$4)`,
      [rid('dlv'), workspaceId, eventId, sub.id],
    );
    deliveries++;
  }
  const job = await enqueueJob({
    workspaceId,
    queue: 'webhooks',
    type: 'webhook.dispatch',
    payload: { eventId, eventType: type },
  });
  await audit(workspaceId, 'platform', 'event.published', { eventId, type, deliveries, jobId: job.id });
  return { id: eventId, type, payload, deliveries, jobId: job.id };
}

/**
 * Attempt one delivery. Claims the row first (pending/retrying -> sending) so
 * the dispatch job and the retry sweep can never send the same delivery twice.
 * Returns the outcome, or 'skipped' if another worker holds it.
 */
export async function attemptDelivery(deliveryId: string): Promise<'delivered' | 'retrying' | 'dead' | 'skipped'> {
  const claimed = await db().query<DeliveryRow & { event_type: string; event_payload: Record<string, unknown>; sub_url: string; sub_secret: string }>(
    `update deliveries d
        set status='sending', attempts = d.attempts + 1, updated_at = now()
       from events e, subscribers s
      where d.id = $1 and d.status in ('pending','retrying')
        and e.id = d.event_id and s.id = d.subscriber_id
      returning d.*, e.type as event_type, e.payload as event_payload, s.url as sub_url, s.secret as sub_secret`,
    [deliveryId],
  );
  const d = claimed.rows[0];
  if (!d) return 'skipped';

  const bodyText = JSON.stringify({
    id: d.event_id,
    type: d.event_type,
    createdAt: iso(d.created_at),
    data: d.event_payload,
  });
  const ts = Math.floor(Date.now() / 1000);
  const signature = signPayload(d.sub_secret, bodyText, ts);

  let status: number | null = null;
  let error: string | null = null;
  try {
    const res = await fetch(d.sub_url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-backline-event': d.event_type,
        'x-backline-delivery': d.id,
        'x-backline-signature': signature,
      },
      body: bodyText,
      signal: AbortSignal.timeout(config.webhookTimeoutMs),
    });
    status = res.status;
    if (!res.ok) error = `endpoint returned HTTP ${res.status}`;
    await res.text().catch(() => undefined); // drain
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  await meter(d.workspace_id, 'deliveries');
  if (error === null) {
    await db().query(
      `update deliveries set status='delivered', last_status=$2, last_error=null, signature=$3,
         delivered_at=now(), updated_at=now() where id=$1`,
      [d.id, status, signature],
    );
    return 'delivered';
  }
  if (d.attempts >= d.max_attempts) {
    await db().query(
      `update deliveries set status='dead', last_status=$2, last_error=$3, signature=$4, updated_at=now() where id=$1`,
      [d.id, status, error, signature],
    );
    await audit(d.workspace_id, 'worker', 'delivery.dead', { deliveryId: d.id, eventId: d.event_id, error });
    return 'dead';
  }
  const next = new Date(Date.now() + backoffSeconds(d.attempts) * 1000);
  await db().query(
    `update deliveries set status='retrying', last_status=$2, last_error=$3, signature=$4,
       next_attempt_at=$5, updated_at=now() where id=$1`,
    [d.id, status, error, signature, next.toISOString()],
  );
  return 'retrying';
}

/** Deliver every due delivery of one event (the webhook.dispatch job handler). */
export async function dispatchEvent(eventId: string): Promise<{ attempted: number; delivered: number }> {
  const due = await db().query<{ id: string }>(
    `select id from deliveries where event_id=$1 and status in ('pending','retrying') and next_attempt_at <= now()`,
    [eventId],
  );
  const outcomes = await Promise.all(due.rows.map((row) => attemptDelivery(row.id)));
  return { attempted: due.rows.length, delivered: outcomes.filter((o) => o === 'delivered').length };
}

/** Worker sweep: attempt due deliveries across all workspaces (retries). */
export async function sweepDeliveries(limit = 20): Promise<number> {
  const due = await db().query<{ id: string }>(
    `select id from deliveries
      where status in ('pending','retrying') and next_attempt_at <= now()
      order by next_attempt_at asc limit $1`,
    [clampInt(limit, 1, 100, 20)],
  );
  const outcomes = await Promise.all(due.rows.map((row) => attemptDelivery(row.id)));
  return outcomes.filter((o) => o !== 'skipped').length;
}

/* ---------------- console routes (JWT) ---------------- */
export const webhooksRouter = Router();
webhooksRouter.use(requireUser);

webhooksRouter.get('/subscribers', h(async (req, res) => {
  const r = await db().query<SubscriberRow>(
    `select * from subscribers where workspace_id=$1 order by created_at asc`,
    [req.auth!.workspaceId],
  );
  res.json({ subscribers: r.rows.map(publicSubscriber) });
}));

webhooksRouter.post('/subscribers', h(async (req, res) => {
  const b = body(req);
  const name = reqString(b, 'name', 80);
  const url = reqString(b, 'url', 500);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw badRequest('"url" must be a valid URL.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw badRequest('"url" must be http(s).');
  let events: string[] = ['*'];
  if (Array.isArray(b.events)) {
    events = b.events.filter((e): e is string => typeof e === 'string').map((e) => e.slice(0, 80));
    if (events.length === 0) events = ['*'];
  } else if (typeof b.events === 'string' && b.events.trim()) {
    events = b.events.split(',').map((e) => e.trim()).filter(Boolean);
  }
  const secret = optString(b, 'secret', 200) || 'whsec_' + crypto.randomBytes(18).toString('hex');
  const r = await db().query<SubscriberRow>(
    `insert into subscribers (id, workspace_id, name, url, secret, events) values ($1,$2,$3,$4,$5,$6) returning *`,
    [rid('sub'), req.auth!.workspaceId, name, url, secret, JSON.stringify(events)],
  );
  await audit(req.auth!.workspaceId, req.auth!.email, 'subscriber.created', { subscriberId: r.rows[0].id, url });
  res.status(201).json({ subscriber: publicSubscriber(r.rows[0]) });
}));

webhooksRouter.delete('/subscribers/:id', h(async (req, res) => {
  const r = await db().query(
    `delete from subscribers where id=$1 and workspace_id=$2`,
    [req.params.id, req.auth!.workspaceId],
  );
  if (!r.rowCount) throw notFound('Subscriber');
  await audit(req.auth!.workspaceId, req.auth!.email, 'subscriber.deleted', { subscriberId: req.params.id });
  res.json({ ok: true });
}));

webhooksRouter.get('/deliveries', h(async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 200, 50);
  const r = await db().query<DeliveryRow>(
    `select d.*, e.type as event_type, s.name as subscriber_name, s.url as subscriber_url
       from deliveries d
       join events e on e.id = d.event_id
       join subscribers s on s.id = d.subscriber_id
      where d.workspace_id = $1
      order by d.created_at desc limit $2`,
    [req.auth!.workspaceId, limit],
  );
  res.json({ deliveries: r.rows.map(publicDelivery) });
}));

/* ---------------- platform route (API key), mounted in app.ts ---------------- */
export async function platformPublish(req: import('express').Request, res: import('express').Response): Promise<void> {
  const b = body(req);
  const type = reqString(b, 'type', 80);
  const event = await publishEvent(req.apiKey!.workspace_id, type, optObject(b, 'payload'));
  res.status(201).json({ event: { id: event.id, type: event.type, deliveries: event.deliveries, jobId: event.jobId } });
}

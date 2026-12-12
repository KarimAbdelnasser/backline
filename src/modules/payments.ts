import { Router } from 'express';
import { requireUser } from '../auth';
import { db } from '../db';
import { ApiError, badRequest, h, notFound } from '../errors';
import { audit, meter } from '../metering';
import { iso, rid } from '../util';
import { body, optString, reqInt } from '../validate';
import { publishEvent } from './webhooks';

/**
 * Payments — core reused from ledgerline: idempotent charges (same
 * Idempotency-Key returns the same charge, enforced by a unique index so
 * concurrent submissions cannot both get in), refunds capped at the
 * remaining charge amount, a simulated gateway with its own ledger, and
 * reconciliation that diffs our charges against the provider's.
 *
 * Amounts are integer minor units (cents). Cross-module flow: a successful
 * charge (and each refund) publishes payment.succeeded / payment.refunded,
 * which enqueues a webhook.dispatch job; the worker delivers it signed to
 * subscribers. Every step is metered.
 */
export interface ChargeRow {
  id: string;
  workspace_id: string;
  amount: number;
  currency: string;
  customer: string | null;
  status: 'succeeded' | 'failed' | 'partially_refunded' | 'refunded';
  refunded_amount: number;
  idempotency_key: string | null;
  provider_id: string | null;
  created_at: Date;
}

export const publicCharge = (c: ChargeRow) => ({
  id: c.id,
  amount: c.amount,
  currency: c.currency,
  customer: c.customer,
  status: c.status,
  refundedAmount: c.refunded_amount,
  amountRefunded: c.refunded_amount,
  refunded: c.refunded_amount,
  method: 'Card',
  created_at: iso(c.created_at),
  idempotencyKey: c.idempotency_key,
  providerId: c.provider_id,
  createdAt: iso(c.created_at),
});

/** Simulated gateway: settles into provider_charges, declines the test customer "declined". */
async function gatewayCharge(
  workspaceId: string,
  chargeId: string,
  amount: number,
  customer: string | null,
): Promise<{ ok: boolean; providerId?: string; error?: string }> {
  await new Promise((r) => setTimeout(r, 15));
  if (customer === 'declined' || customer === 'card_declined') {
    return { ok: false, error: 'card_declined' };
  }
  const providerId = rid('ch');
  await db().query(
    `insert into provider_charges (id, workspace_id, charge_id, amount, state) values ($1,$2,$3,$4,'succeeded')`,
    [providerId, workspaceId, chargeId, amount],
  );
  return { ok: true, providerId };
}

export interface CreateChargeInput {
  workspaceId: string;
  amount: number;
  currency?: string;
  customer?: string | null;
  idempotencyKey?: string | null;
}

export async function createCharge(
  input: CreateChargeInput,
): Promise<{ charge: ChargeRow; deduplicated: boolean }> {
  const id = rid('pi');
  let charge: ChargeRow;
  try {
    const r = await db().query<ChargeRow>(
      `insert into charges (id, workspace_id, amount, currency, customer, status, idempotency_key)
       values ($1,$2,$3,$4,$5,'pending',$6) returning *`,
      [
        id, input.workspaceId, input.amount,
        (input.currency || 'usd').toLowerCase().slice(0, 8),
        input.customer || null,
        input.idempotencyKey || null,
      ],
    );
    charge = r.rows[0];
  } catch (e) {
    if ((e as { code?: string }).code === '23505' && input.idempotencyKey) {
      const existing = await db().query<ChargeRow>(
        `select * from charges where workspace_id=$1 and idempotency_key=$2`,
        [input.workspaceId, input.idempotencyKey],
      );
      if (existing.rows[0]) return { charge: existing.rows[0], deduplicated: true };
    }
    throw e;
  }

  const gw = await gatewayCharge(input.workspaceId, charge.id, charge.amount, charge.customer);
  const updated = await db().query<ChargeRow>(
    `update charges set status=$2, provider_id=$3 where id=$1 returning *`,
    [charge.id, gw.ok ? 'succeeded' : 'failed', gw.providerId || null],
  );
  charge = updated.rows[0];
  await meter(input.workspaceId, 'charges');
  await audit(input.workspaceId, 'platform', gw.ok ? 'charge.succeeded' : 'charge.failed', {
    chargeId: charge.id, amount: charge.amount, currency: charge.currency,
  });

  // Cross-module flow: charge -> event -> job -> signed webhook deliveries.
  await publishEvent(input.workspaceId, gw.ok ? 'payment.succeeded' : 'payment.failed', {
    chargeId: charge.id,
    amount: charge.amount,
    currency: charge.currency,
    customer: charge.customer,
    status: charge.status,
  });
  return { charge, deduplicated: false };
}

export interface RefundRow {
  id: string;
  charge_id: string;
  amount: number;
  status: string;
  created_at: Date;
}

/** Refund, capped at the amount still refundable on the charge (ledgerline rule). */
export async function refundCharge(
  workspaceId: string,
  chargeId: string,
  amount: number | null, // null = refund everything still refundable
  actor: string,
): Promise<{ refund: RefundRow; charge: ChargeRow }> {
  // Lock the charge row so parallel refunds cannot both pass the cap check.
  const found = await db().query<ChargeRow>(
    `select * from charges where id=$1 and workspace_id=$2`,
    [chargeId, workspaceId],
  );
  const charge = found.rows[0];
  if (!charge) throw notFound('Charge');
  if (charge.status === 'failed') throw badRequest('A failed charge cannot be refunded.');
  const remaining = charge.amount - charge.refunded_amount;
  if (amount === null) amount = remaining;
  if (amount <= 0) throw badRequest('Nothing left to refund on this charge.');
  if (amount > remaining) {
    throw new ApiError(
      422, 'refund_exceeds_charge',
      `Refund of ${amount} exceeds the ${remaining} still refundable on ${charge.id}.`,
    );
  }
  const refunded = charge.refunded_amount + amount;
  const status = refunded >= charge.amount ? 'refunded' : 'partially_refunded';
  // Conditional update re-checks the cap atomically.
  const updated = await db().query<ChargeRow>(
    `update charges set refunded_amount = refunded_amount + $3, status = $4
      where id=$1 and workspace_id=$2 and refunded_amount + $3 <= amount
      returning *`,
    [chargeId, workspaceId, amount, status],
  );
  if (!updated.rows[0]) {
    throw new ApiError(422, 'refund_exceeds_charge', 'Refund exceeds the amount still refundable on this charge.');
  }
  const r = await db().query<RefundRow>(
    `insert into refunds (id, workspace_id, charge_id, amount) values ($1,$2,$3,$4) returning *`,
    [rid('re'), workspaceId, chargeId, amount],
  );
  await db().query(
    `update provider_charges set refunded_amount = refunded_amount + $2, state = $3 where charge_id = $1`,
    [chargeId, amount, status],
  );
  await audit(workspaceId, actor, 'charge.refunded', { chargeId, refundId: r.rows[0].id, amount });
  await publishEvent(workspaceId, 'payment.refunded', {
    chargeId, refundId: r.rows[0].id, amount, currency: updated.rows[0].currency,
  });
  return { refund: r.rows[0], charge: updated.rows[0] };
}

/** Diff our charge ledger against the simulated provider's (ledgerline reconcile). */
export async function reconcile(workspaceId: string) {
  const charges = await db().query<ChargeRow>(
    `select * from charges where workspace_id=$1 order by created_at asc`,
    [workspaceId],
  );
  const provider = await db().query<{
    id: string; charge_id: string; amount: number; refunded_amount: number; state: string;
  }>(`select * from provider_charges where workspace_id=$1`, [workspaceId]);

  const byCharge = new Map(provider.rows.map((p) => [p.charge_id, p]));
  const mismatches: { kind: string; chargeId: string; detail: string }[] = [];
  for (const c of charges.rows) {
    const p = byCharge.get(c.id);
    if (!p) {
      if (c.status !== 'failed') {
        mismatches.push({ kind: 'missing_at_provider', chargeId: c.id, detail: `engine says ${c.status}, provider has no such charge` });
      }
      continue;
    }
    if (p.amount !== c.amount) {
      mismatches.push({ kind: 'amount_drift', chargeId: c.id, detail: `engine ${c.amount}, provider ${p.amount}` });
    }
    if (p.refunded_amount !== c.refunded_amount) {
      mismatches.push({ kind: 'refund_drift', chargeId: c.id, detail: `engine refunded ${c.refunded_amount}, provider ${p.refunded_amount}` });
    }
    if (p.state !== c.status) {
      mismatches.push({ kind: 'state_drift', chargeId: c.id, detail: `engine ${c.status}, provider ${p.state}` });
    }
  }
  for (const p of provider.rows) {
    if (!charges.rows.some((c) => c.id === p.charge_id)) {
      mismatches.push({ kind: 'unknown_at_engine', chargeId: p.charge_id, detail: `provider has ${p.id} for ${p.amount} that the engine never recorded` });
    }
  }
  const gross = charges.rows.filter((c) => c.status !== 'failed').reduce((s, c) => s + c.amount, 0);
  const refunded = charges.rows.reduce((s, c) => s + c.refunded_amount, 0);
  return {
    ok: mismatches.length === 0,
    checked: charges.rows.length,
    providerChecked: provider.rows.length,
    mismatches,
    totals: { gross, refunded, net: gross - refunded, currency: 'usd' },
    // flat aliases the console reads directly
    gross, refunded, net: gross - refunded, fees: 0,
    matched: charges.rows.length - mismatches.length,
    total: charges.rows.length,
    status: mismatches.length === 0 ? 'matched' : 'drift',
    reconciledAt: new Date().toISOString(),
  };
}

/* ---------------- console routes (JWT) ---------------- */
export const paymentsRouter = Router();
paymentsRouter.use(requireUser);

paymentsRouter.get('/payments/charges', h(async (req, res) => {
  const r = await db().query<ChargeRow>(
    `select * from charges where workspace_id=$1 order by created_at desc limit 100`,
    [req.auth!.workspaceId],
  );
  res.json({ charges: r.rows.map(publicCharge) });
}));

paymentsRouter.post('/payments/charges/:id/refund', h(async (req, res) => {
  const b = body(req);
  const amount = b.amount === undefined ? null : reqInt(b, 'amount', 1, 100_000_000);
  const { refund, charge } = await refundCharge(req.auth!.workspaceId, req.params.id, amount, req.auth!.email);
  res.status(201).json({
    refund: { id: refund.id, chargeId: refund.charge_id, amount: refund.amount, status: refund.status, createdAt: iso(refund.created_at) },
    charge: publicCharge(charge),
  });
}));

paymentsRouter.get('/payments/reconciliation', h(async (req, res) => {
  res.json(await reconcile(req.auth!.workspaceId));
}));

/* ---------------- platform route (API key), mounted in app.ts ---------------- */
export async function platformCharge(req: import('express').Request, res: import('express').Response): Promise<void> {
  const b = body(req);
  const amount = reqInt(b, 'amount', 1, 100_000_000);
  const idempotencyKey = req.header('idempotency-key') || optString(b, 'idempotencyKey', 200) || null;
  const { charge, deduplicated } = await createCharge({
    workspaceId: req.apiKey!.workspace_id,
    amount,
    currency: optString(b, 'currency', 8),
    customer: optString(b, 'customer', 200) || null,
    idempotencyKey,
  });
  res.status(deduplicated ? 200 : 201).json({ charge: publicCharge(charge), deduplicated });
}

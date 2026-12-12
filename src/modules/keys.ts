import crypto from 'node:crypto';
import { Router } from 'express';
import { monthKey, requireUser, type ApiKeyRow } from '../auth';
import { config } from '../config';
import { db } from '../db';
import { h, notFound } from '../errors';
import { audit } from '../metering';
import { clampInt, iso, rid, sha } from '../util';
import { body, optString } from '../validate';

/**
 * API key management — core reused from keyline: only the SHA-256 hash and a
 * short prefix are stored; the plaintext secret is returned exactly once, at
 * creation.
 */
export const publicKey = (k: ApiKeyRow & { month_hits?: number }) => ({
  id: k.id,
  name: k.name,
  prefix: k.prefix,
  rateLimit: k.rate_limit,
  monthlyQuota: k.monthly_quota,
  monthUsed: k.month_hits ?? 0,
  revoked: !!k.revoked_at,
  lastUsedAt: iso(k.last_used_at),
  createdAt: iso(k.created_at),
  rate_limit: k.rate_limit,
  quota: k.monthly_quota,
  quota_used: k.month_hits ?? 0,
  last_used_at: iso(k.last_used_at),
  created_at: iso(k.created_at),
});

export async function createApiKey(
  workspaceId: string,
  name: string,
  rateLimit = config.defaultRateLimit,
  monthlyQuota = config.defaultMonthlyQuota,
  fixedPlaintext?: string,
): Promise<{ key: ApiKeyRow; secret: string }> {
  const secret = fixedPlaintext || 'bk_live_' + crypto.randomBytes(20).toString('hex');
  const r = await db().query<ApiKeyRow>(
    `insert into api_keys (id, workspace_id, name, prefix, hash, rate_limit, monthly_quota)
     values ($1,$2,$3,$4,$5,$6,$7) returning *`,
    [rid('key'), workspaceId, name, secret.slice(0, 16), sha(secret), rateLimit, monthlyQuota],
  );
  return { key: r.rows[0], secret };
}

export const keysRouter = Router();
keysRouter.use(requireUser);

keysRouter.get('/keys', h(async (req, res) => {
  const r = await db().query<ApiKeyRow & { month_hits: number }>(
    `select k.*,
       coalesce((select hits from quota_months q where q.key_id = k.id and q.month = $2), 0)::int as month_hits
     from api_keys k
     where k.workspace_id = $1 and k.revoked_at is null
     order by k.created_at asc`,
    [req.auth!.workspaceId, monthKey()],
  );
  res.json({ keys: r.rows.map(publicKey) });
}));

keysRouter.post('/keys', h(async (req, res) => {
  const b = body(req);
  const name = optString(b, 'name', 80) || 'Untitled key';
  const rateLimit = clampInt(b.rateLimit ?? b.rate_limit, 1, 100_000, config.defaultRateLimit);
  const monthlyQuota = clampInt(b.monthlyQuota ?? b.monthly_quota, 1, 100_000_000, config.defaultMonthlyQuota);
  const { key, secret } = await createApiKey(req.auth!.workspaceId, name, rateLimit, monthlyQuota);
  await audit(req.auth!.workspaceId, req.auth!.email, 'key.created', { keyId: key.id, name });
  // The secret is shown once; only its hash is stored.
  res.status(201).json({ key: { ...publicKey(key), secret } });
}));

keysRouter.delete('/keys/:id', h(async (req, res) => {
  const r = await db().query(
    `update api_keys set revoked_at = now()
      where id=$1 and workspace_id=$2 and revoked_at is null`,
    [req.params.id, req.auth!.workspaceId],
  );
  if (!r.rowCount) throw notFound('API key');
  await audit(req.auth!.workspaceId, req.auth!.email, 'key.revoked', { keyId: req.params.id });
  res.json({ ok: true });
}));

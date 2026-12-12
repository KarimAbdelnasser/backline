import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config';
import { db } from './db';
import { ApiError, unauthorized } from './errors';
import { meter } from './metering';
import { sha } from './util';

/* ------------------------------------------------------------------ */
/* Passwords: scrypt with per-user salt, constant-time comparison.     */
/* ------------------------------------------------------------------ */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [, salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

/* ------------------------------------------------------------------ */
/* Console sessions: HS256 JWT, hand-rolled to keep dependencies to    */
/* express + pg only.                                                  */
/* ------------------------------------------------------------------ */
const b64url = (buf: Buffer | string): string =>
  Buffer.from(buf).toString('base64url');

export interface TokenPayload {
  sub: string; // user id
  ws: string; // workspace id
  email: string;
  iat: number;
  exp: number;
}

export function signToken(userId: string, workspaceId: string, email: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({ sub: userId, ws: workspaceId, email, iat: now, exp: now + config.jwtTtlSeconds }),
  );
  const sig = crypto.createHmac('sha256', config.jwtSecret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const [header, payload, sig] = token.split('.');
  if (!header || !payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.ws || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: { userId: string; workspaceId: string; email: string };
      apiKey?: ApiKeyRow;
    }
  }
}

/** JWT guard for console APIs (/api/*). */
export function requireUser(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const payload = token ? verifyToken(token) : null;
  if (!payload) return next(unauthorized('Missing or invalid session token.'));
  req.auth = { userId: payload.sub, workspaceId: payload.ws, email: payload.email };
  next();
}

/* ------------------------------------------------------------------ */
/* Platform API keys (core reused from keyline): hashed keys,          */
/* per-minute fixed-window rate limit, monthly quota. Each counter is  */
/* incremented and read in a single upsert, so parallel requests       */
/* cannot both slip under the limit. Rate-limited calls do not count   */
/* against the monthly quota.                                          */
/* ------------------------------------------------------------------ */
export interface ApiKeyRow {
  id: string;
  workspace_id: string;
  name: string;
  prefix: string;
  hash: string;
  rate_limit: number;
  monthly_quota: number;
  revoked_at: Date | null;
  last_used_at: Date | null;
  created_at: Date;
}

export const minuteWindow = (d = new Date()): Date => {
  const t = new Date(d);
  t.setUTCSeconds(0, 0);
  return t;
};
export const monthKey = (d = new Date()): string =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10);

export type ConsumeResult =
  | { ok: true; key: ApiKeyRow; headers: Record<string, string | number> }
  | { ok: false; status: 401 | 429; code: string; message: string; headers?: Record<string, string | number> };

export async function consumeApiKey(rawKey: string, now = new Date()): Promise<ConsumeResult> {
  const c = db();
  const found = await c.query<ApiKeyRow>('select * from api_keys where hash = $1', [sha(rawKey)]);
  if (!found.rows[0]) return { ok: false, status: 401, code: 'invalid_key', message: 'Unknown API key.' };
  const key = found.rows[0];
  if (key.revoked_at) return { ok: false, status: 401, code: 'key_revoked', message: 'This API key was revoked.' };

  const win = minuteWindow(now);
  const rw = await c.query<{ hits: number }>(
    `insert into rate_windows (key_id, window_start, hits) values ($1,$2,1)
     on conflict (key_id, window_start) do update set hits = rate_windows.hits + 1 returning hits`,
    [key.id, win.toISOString()],
  );
  const hits = rw.rows[0].hits;
  const headers: Record<string, string | number> = {
    'x-ratelimit-limit': key.rate_limit,
    'x-ratelimit-remaining': Math.max(0, key.rate_limit - hits),
    'x-ratelimit-reset': Math.ceil((win.getTime() + 60_000) / 1000),
  };
  if (hits > key.rate_limit) {
    const retryAfter = Math.max(1, Math.ceil((win.getTime() + 60_000 - now.getTime()) / 1000));
    return {
      ok: false, status: 429, code: 'rate_limited',
      message: 'Rate limit exceeded for this API key.',
      headers: { ...headers, 'retry-after': retryAfter },
    };
  }

  const month = monthKey(now);
  const qm = await c.query<{ hits: number }>(
    `insert into quota_months (key_id, month, hits) values ($1,$2,1)
     on conflict (key_id, month) do update set hits = quota_months.hits + 1 returning hits`,
    [key.id, month],
  );
  const used = qm.rows[0].hits;
  headers['x-quota-limit'] = key.monthly_quota;
  headers['x-quota-remaining'] = Math.max(0, key.monthly_quota - used);
  if (used > key.monthly_quota) {
    return {
      ok: false, status: 429, code: 'quota_exceeded',
      message: 'Monthly quota exhausted for this API key.',
      headers,
    };
  }

  await c.query('update api_keys set last_used_at = now() where id = $1', [key.id]);
  return { ok: true, key, headers };
}

/** X-Api-Key guard for platform APIs (/v1/*). Meters every accepted request. */
export function requireApiKey(req: Request, res: Response, next: NextFunction): void {
  const raw = req.header('x-api-key') || '';
  if (!raw) return next(new ApiError(401, 'invalid_key', 'Missing X-Api-Key header.'));
  consumeApiKey(raw)
    .then(async (result) => {
      if (result.headers) {
        for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, String(v));
      }
      if (!result.ok) return next(new ApiError(result.status, result.code, result.message));
      req.apiKey = result.key;
      await meter(result.key.workspace_id, 'requests');
      next();
    })
    .catch(next);
}

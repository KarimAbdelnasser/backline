import crypto from 'node:crypto';

export const rid = (prefix: string): string => prefix + '_' + crypto.randomBytes(10).toString('hex');

/** SHA-256 hex. API keys are stored and looked up by hash, never in plain text (from keyline). */
export const sha = (s: string): string => crypto.createHash('sha256').update(s).digest('hex');

/**
 * Webhook signature (from notify / ledgerline): HMAC-SHA256 over `timestamp.body`,
 * sent as `X-Backline-Signature: t=<unix>,v1=<hex>`. The timestamp inside the
 * signed payload lets receivers reject replays outside a tolerance window.
 */
export function signPayload(secret: string, body: string, tsSeconds: number): string {
  const sig = crypto.createHmac('sha256', secret).update(`${tsSeconds}.${body}`).digest('hex');
  return `t=${tsSeconds},v1=${sig}`;
}

export function verifySignature(
  secret: string,
  body: string,
  header: string,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const ts = Number(parts.t);
  if (!ts || !parts.v1) return false;
  if (Math.abs(nowSeconds - ts) > toleranceSeconds) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Seconds before the next attempt: 2, 4, 8, 16, 32, then 60 (from jobline). */
export const backoffSeconds = (attempt: number): number => Math.min(60, Math.pow(2, attempt));

export function clampInt(v: unknown, min: number, max: number, dflt: number): number {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) ? dflt : Math.min(max, Math.max(min, n));
}

export const iso = (d: Date | string | null | undefined): string | null =>
  d == null ? null : new Date(d).toISOString();

import { Router } from 'express';
import { hashPassword, monthKey, requireUser, signToken, verifyPassword } from '../auth';
import { db } from '../db';
import { ApiError, badRequest, conflict, h } from '../errors';
import { audit } from '../metering';
import { clampInt, iso, rid } from '../util';
import { body, optString, reqString } from '../validate';
import { ensureQueue } from './queues';

/** Console identity (signup/login), overview aggregates and the audit log. */

interface UserRow {
  id: string;
  workspace_id: string;
  name: string;
  email: string;
  password_hash: string;
}
interface WorkspaceRow {
  id: string;
  name: string;
  plan: string;
  created_at: Date;
}

const publicUser = (u: UserRow) => ({ id: u.id, name: u.name, email: u.email });
const publicWorkspace = (w: WorkspaceRow) => ({
  id: w.id, name: w.name, plan: w.plan, createdAt: iso(w.created_at),
});

async function sessionFor(user: UserRow) {
  const ws = await db().query<WorkspaceRow>('select * from workspaces where id=$1', [user.workspace_id]);
  return {
    token: signToken(user.id, user.workspace_id, user.email),
    user: publicUser(user),
    workspace: publicWorkspace(ws.rows[0]),
  };
}

export const authRouter = Router();

authRouter.post('/auth/signup', h(async (req, res) => {
  const b = body(req);
  const email = reqString(b, 'email', 200).toLowerCase();
  const password = reqString(b, 'password', 200);
  const name = optString(b, 'name', 80) || email.split('@')[0];
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw badRequest('"email" must be a valid email address.');
  if (password.length < 8) throw badRequest('"password" must be at least 8 characters.');

  const existing = await db().query('select id from users where email=$1', [email]);
  if (existing.rows[0]) throw conflict('An account with this email already exists.');

  const workspaceId = rid('ws');
  const workspaceName = optString(b, 'workspace', 80) || `${name}'s workspace`;
  await db().query(`insert into workspaces (id, name) values ($1,$2)`, [workspaceId, workspaceName]);
  const user = await db().query<UserRow>(
    `insert into users (id, workspace_id, name, email, password_hash) values ($1,$2,$3,$4,$5) returning *`,
    [rid('usr'), workspaceId, name, email, hashPassword(password)],
  );
  await ensureQueue(workspaceId, 'default');
  await audit(workspaceId, email, 'workspace.created', { name: workspaceName });
  res.status(201).json(await sessionFor(user.rows[0]));
}));

authRouter.post('/auth/login', h(async (req, res) => {
  const b = body(req);
  const email = reqString(b, 'email', 200).toLowerCase();
  const password = reqString(b, 'password', 200);
  const r = await db().query<UserRow>('select * from users where email=$1', [email]);
  const user = r.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new ApiError(401, 'invalid_credentials', 'Email or password is incorrect.');
  }
  res.json(await sessionFor(user));
}));

export const consoleRouter = Router();
consoleRouter.use(requireUser);

/**
 * GET /api/overview — 30-day usage totals, a 14-day daily series (zero-filled)
 * and quota headroom across the workspace's active keys.
 */
consoleRouter.get('/overview', h(async (req, res) => {
  const ws = req.auth!.workspaceId;
  const usage = await db().query<{ module: string; total: number }>(
    `select module, coalesce(sum(count),0)::int as total from usage_daily
      where workspace_id=$1 and day >= current_date - 29 group by module`,
    [ws],
  );
  const totals = { requests: 0, jobs: 0, deliveries: 0, charges: 0 };
  for (const row of usage.rows) {
    if (row.module in totals) totals[row.module as keyof typeof totals] = row.total;
  }

  const daily = await db().query<{ day: string; module: string; count: number }>(
    `select to_char(day, 'YYYY-MM-DD') as day, module, count
       from usage_daily
      where workspace_id=$1 and day >= current_date - 13`,
    [ws],
  );
  const byDay = new Map<string, { day: string; requests: number; jobs: number; deliveries: number; charges: number }>();
  for (let i = 13; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    byDay.set(day, { day, requests: 0, jobs: 0, deliveries: 0, charges: 0 });
  }
  for (const row of daily.rows) {
    const entry = byDay.get(row.day);
    if (entry && row.module in entry) {
      (entry as unknown as Record<string, number>)[row.module] = row.count;
    }
  }

  const quota = await db().query<{ rate_limit: number; monthly_quota: number; month_used: number; keys: number }>(
    `select coalesce(sum(k.rate_limit),0)::int as rate_limit,
            coalesce(sum(k.monthly_quota),0)::int as monthly_quota,
            coalesce((select sum(q.hits) from quota_months q
                        join api_keys kk on kk.id = q.key_id
                       where kk.workspace_id=$1 and q.month=$2),0)::int as month_used,
            count(*)::int as keys
       from api_keys k
      where k.workspace_id=$1 and k.revoked_at is null`,
    [ws, monthKey()],
  );
  const q = quota.rows[0];

  const wsRow = await db().query<WorkspaceRow>('select * from workspaces where id=$1', [ws]);
  res.json({
    workspace: wsRow.rows[0] ? publicWorkspace(wsRow.rows[0]) : null,
    usage: totals,
    series: [...byDay.values()],
    quotas: {
      rateLimitPerMinute: q.rate_limit,
      monthlyQuota: q.monthly_quota,
      monthlyUsed: q.month_used,
      monthlyRemaining: Math.max(0, q.monthly_quota - q.month_used),
      activeKeys: q.keys,
      requests: { used: q.month_used, limit: q.monthly_quota },
      jobs: { used: totals.jobs, limit: q.monthly_quota },
      deliveries: { used: totals.deliveries, limit: q.monthly_quota },
      charges: { used: totals.charges, limit: q.monthly_quota },
    },
  });
}));

consoleRouter.get('/logs', h(async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 200, 50);
  const r = await db().query<{
    id: string; actor: string; action: string; detail: Record<string, unknown>; created_at: Date;
  }>(
    `select id, actor, action, detail, created_at from audit_log
      where workspace_id=$1 order by created_at desc, id desc limit $2`,
    [req.auth!.workspaceId, limit],
  );
  res.json({
    logs: r.rows.map((l) => ({
      id: String(l.id), actor: l.actor, action: l.action, detail: l.detail,
      target: (l.detail?.chargeId || l.detail?.jobId || l.detail?.keyId || l.detail?.subscriberId || l.detail?.queue || l.detail?.type || null) as string | null,
      createdAt: iso(l.created_at), created_at: iso(l.created_at),
    })),
  });
}));

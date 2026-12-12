import { Router } from 'express';
import { requireUser } from '../auth';
import { config } from '../config';
import { db } from '../db';
import { badRequest, h, notFound } from '../errors';
import { audit, meter } from '../metering';
import { backoffSeconds, clampInt, iso, rid } from '../util';
import { body, optObject, optString, reqString } from '../validate';

/**
 * Durable job queues — core reused from jobline: lease-based claiming with
 * FOR UPDATE SKIP LOCKED, exponential backoff, dead-lettering after
 * max_attempts, and replay. A running job whose lease lapses (worker died)
 * becomes claimable again.
 */
export interface JobRow {
  id: string;
  workspace_id: string;
  queue_id: string;
  queue_name: string;
  type: string;
  payload: Record<string, unknown>;
  status: 'queued' | 'running' | 'retrying' | 'succeeded' | 'dead';
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
  lease_expires_at: Date | null;
  lease_owner: string | null;
  last_error: string | null;
  result: unknown;
  replay_of: string | null;
  created_at: Date;
  updated_at: Date;
  finished_at: Date | null;
}

export const publicJob = (j: JobRow) => ({
  id: j.id,
  queue: j.queue_name,
  queueId: j.queue_id,
  type: j.type,
  payload: j.payload,
  status: j.status,
  attempts: j.attempts,
  maxAttempts: j.max_attempts,
  nextAttemptAt: iso(j.next_attempt_at),
  leaseExpiresAt: iso(j.lease_expires_at),
  lastError: j.last_error,
  result: j.result,
  replayOf: j.replay_of,
  name: j.type,
  createdAt: iso(j.created_at),
  created_at: iso(j.created_at),
  updatedAt: iso(j.updated_at),
  finishedAt: iso(j.finished_at),
});

export async function ensureQueue(workspaceId: string, name: string): Promise<{ id: string; name: string }> {
  const clean = name.trim().slice(0, 60) || 'default';
  const r = await db().query<{ id: string; name: string }>(
    `insert into queues (id, workspace_id, name) values ($1,$2,$3)
     on conflict (workspace_id, name) do update set name = excluded.name
     returning id, name`,
    [rid('que'), workspaceId, clean],
  );
  return r.rows[0];
}

export interface EnqueueInput {
  workspaceId: string;
  queue: string;
  type?: string;
  payload?: Record<string, unknown>;
  maxAttempts?: number;
  delaySeconds?: number;
  replayOf?: string;
}

export async function enqueueJob(input: EnqueueInput): Promise<JobRow> {
  const queue = await ensureQueue(input.workspaceId, input.queue);
  const next = new Date(Date.now() + (input.delaySeconds || 0) * 1000);
  const r = await db().query<JobRow>(
    `insert into jobs (id, workspace_id, queue_id, queue_name, type, payload, max_attempts, next_attempt_at, replay_of)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
    [
      rid('job'), input.workspaceId, queue.id, queue.name,
      (input.type || 'task').slice(0, 80),
      JSON.stringify(input.payload || {}),
      clampInt(input.maxAttempts, 1, 10, 5),
      next.toISOString(),
      input.replayOf || null,
    ],
  );
  await meter(input.workspaceId, 'jobs');
  return r.rows[0];
}

/**
 * Claim up to `limit` due jobs for `owner`. Single statement: the picked rows
 * are locked FOR UPDATE SKIP LOCKED, so concurrent workers each take
 * different jobs and never block on each other (jobline's claim, verbatim in
 * spirit). Attempts increment at claim time.
 */
export async function claimJobs(limit: number, owner: string): Promise<JobRow[]> {
  const lease = new Date(Date.now() + config.jobLeaseSeconds * 1000);
  const r = await db().query<JobRow>(
    `with picked as (
       select id from jobs
       where (status in ('queued','retrying') and next_attempt_at <= now())
          or (status = 'running' and lease_expires_at < now())
       order by next_attempt_at asc
       limit $1
       for update skip locked
     )
     update jobs j
        set status = 'running',
            attempts = j.attempts + 1,
            lease_expires_at = $2,
            lease_owner = $3,
            updated_at = now()
       from picked
      where j.id = picked.id
      returning j.*`,
    [clampInt(limit, 1, 50, 10), lease.toISOString(), owner],
  );
  return r.rows;
}

export async function ackJob(job: JobRow, result: unknown): Promise<void> {
  await db().query(
    `update jobs set status='succeeded', result=$2, last_error=null, finished_at=now(),
       updated_at=now(), lease_expires_at=null, lease_owner=null where id=$1`,
    [job.id, JSON.stringify(result ?? null)],
  );
}

/** Fail a claimed job: retry with backoff, or dead-letter when attempts run out. */
export async function failJob(job: JobRow, error: string): Promise<'retrying' | 'dead'> {
  if (job.attempts >= job.max_attempts) {
    await db().query(
      `update jobs set status='dead', last_error=$2, finished_at=now(), updated_at=now(),
         lease_expires_at=null, lease_owner=null where id=$1`,
      [job.id, error],
    );
    await audit(job.workspace_id, 'worker', 'job.dead', { jobId: job.id, type: job.type, error });
    return 'dead';
  }
  const next = new Date(Date.now() + backoffSeconds(job.attempts) * 1000);
  await db().query(
    `update jobs set status='retrying', last_error=$2, next_attempt_at=$3, updated_at=now(),
       lease_expires_at=null, lease_owner=null where id=$1`,
    [job.id, error, next.toISOString()],
  );
  return 'retrying';
}

/** Requeue a copy of a job (typically a dead one), linked back to it. */
export async function replayJob(workspaceId: string, jobId: string): Promise<JobRow> {
  const r = await db().query<JobRow>('select * from jobs where id=$1 and workspace_id=$2', [jobId, workspaceId]);
  const job = r.rows[0];
  if (!job) throw notFound('Job');
  const copy = await enqueueJob({
    workspaceId,
    queue: job.queue_name,
    type: job.type,
    payload: job.payload,
    maxAttempts: job.max_attempts,
    replayOf: job.id,
  });
  await audit(workspaceId, 'console', 'job.replayed', { jobId: job.id, newJobId: copy.id });
  return copy;
}

/* ---------------- console routes (JWT) ---------------- */
export const queuesRouter = Router();
queuesRouter.use(requireUser);

queuesRouter.get('/queues', h(async (req, res) => {
  const ws = req.auth!.workspaceId;
  const r = await db().query(
    `select q.id, q.name, q.created_at,
       count(j.id)::int as total,
       count(j.id) filter (where j.status in ('queued','retrying'))::int as queued,
       count(j.id) filter (where j.status = 'running')::int as running,
       count(j.id) filter (where j.status = 'succeeded')::int as succeeded,
       count(j.id) filter (where j.status = 'dead')::int as dead
     from queues q left join jobs j on j.queue_id = q.id
     where q.workspace_id = $1
     group by q.id, q.name, q.created_at
     order by q.created_at asc`,
    [ws],
  );
  res.json({
    queues: r.rows.map((q: Record<string, unknown>) => ({
      id: q.id, name: q.name, createdAt: iso(q.created_at as Date),
      waiting: q.queued, active: q.running, completed: q.succeeded, failed: q.dead, dead: q.dead,
      counts: { total: q.total, queued: q.queued, running: q.running, succeeded: q.succeeded, dead: q.dead },
    })),
  });
}));

queuesRouter.post('/queues', h(async (req, res) => {
  const b = body(req);
  const name = reqString(b, 'name', 60);
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) throw badRequest('"name" may contain letters, digits, dot, dash and underscore.');
  const queue = await ensureQueue(req.auth!.workspaceId, name);
  await audit(req.auth!.workspaceId, req.auth!.email, 'queue.created', { queue: queue.name });
  res.status(201).json({ queue: { id: queue.id, name: queue.name } });
}));

queuesRouter.get('/queues/:id/jobs', h(async (req, res) => {
  const ws = req.auth!.workspaceId;
  const limit = clampInt(req.query.limit, 1, 200, 50);
  // Accept either the queue id or its name.
  const r = await db().query<JobRow>(
    `select * from jobs where workspace_id=$1 and (queue_id=$2 or queue_name=$2)
     order by created_at desc limit $3`,
    [ws, req.params.id, limit],
  );
  res.json({ jobs: r.rows.map(publicJob) });
}));

queuesRouter.post('/jobs/:id/replay', h(async (req, res) => {
  const job = await replayJob(req.auth!.workspaceId, req.params.id);
  res.status(201).json({ job: publicJob(job) });
}));

/* ---------------- platform route (API key), mounted in app.ts ---------------- */
export async function platformEnqueue(req: import('express').Request, res: import('express').Response): Promise<void> {
  const b = body(req);
  const queue = optString(b, 'queue', 60) || 'default';
  const job = await enqueueJob({
    workspaceId: req.apiKey!.workspace_id,
    queue,
    type: optString(b, 'type', 80),
    payload: optObject(b, 'payload'),
    maxAttempts: typeof b.maxAttempts === 'number' ? b.maxAttempts : undefined,
    delaySeconds: typeof b.delaySeconds === 'number' ? Math.max(0, b.delaySeconds) : undefined,
  });
  res.status(201).json({ job: publicJob(job) });
}

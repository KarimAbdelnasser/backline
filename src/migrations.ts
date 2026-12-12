/**
 * Backline schema. One workspace owns keys, queues, jobs, subscribers,
 * deliveries, charges and usage — the four source projects (keyline, jobline,
 * notify, ledgerline) unified behind a single tenant boundary.
 * Money is integer minor units (cents). IDs are prefixed text (ws_, key_, job_…).
 */
export const MIGRATIONS_SQL = `
create table if not exists workspaces (
  id text primary key,
  name text not null,
  plan text not null default 'growth',
  created_at timestamptz not null default now()
);
create table if not exists users (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  name text not null,
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- keyline core: hashed API keys, fixed-window rate limits, monthly quotas
create table if not exists api_keys (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  name text not null,
  prefix text not null,
  hash text not null unique,
  rate_limit integer not null default 120,
  monthly_quota integer not null default 100000,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists rate_windows (
  key_id text not null references api_keys(id) on delete cascade,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key_id, window_start)
);
create table if not exists quota_months (
  key_id text not null references api_keys(id) on delete cascade,
  month date not null,
  hits integer not null default 0,
  primary key (key_id, month)
);

-- jobline core: durable queues with leases, backoff and dead letters
create table if not exists queues (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);
create table if not exists jobs (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  queue_id text not null references queues(id) on delete cascade,
  queue_name text not null,
  type text not null default 'task',
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued', -- queued|running|retrying|succeeded|dead
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  next_attempt_at timestamptz not null default now(),
  lease_expires_at timestamptz,
  lease_owner text,
  last_error text,
  result jsonb,
  replay_of text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists jobs_due on jobs (status, next_attempt_at);
create index if not exists jobs_ws_queue on jobs (workspace_id, queue_id, created_at desc);

-- notify core: subscribers, events, signed deliveries with retries
create table if not exists subscribers (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  name text not null,
  url text not null,
  secret text not null,
  events jsonb not null default '["*"]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists events (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists deliveries (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  event_id text not null references events(id) on delete cascade,
  subscriber_id text not null references subscribers(id) on delete cascade,
  status text not null default 'pending', -- pending|sending|delivered|retrying|dead
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  next_attempt_at timestamptz not null default now(),
  last_status integer,
  last_error text,
  signature text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index if not exists deliveries_due on deliveries (status, next_attempt_at);
create index if not exists deliveries_ws on deliveries (workspace_id, created_at desc);

-- ledgerline core: idempotent charges, capped refunds, provider ledger for reconciliation
create table if not exists charges (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  amount integer not null,
  currency text not null default 'usd',
  customer text,
  status text not null default 'succeeded', -- succeeded|failed|partially_refunded|refunded
  refunded_amount integer not null default 0,
  idempotency_key text,
  provider_id text,
  created_at timestamptz not null default now(),
  unique (workspace_id, idempotency_key)
);
create table if not exists refunds (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  charge_id text not null references charges(id) on delete cascade,
  amount integer not null,
  status text not null default 'succeeded',
  created_at timestamptz not null default now()
);
-- The simulated gateway's own ledger; reconciliation diffs charges against it.
create table if not exists provider_charges (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  charge_id text not null,
  amount integer not null,
  refunded_amount integer not null default 0,
  state text not null default 'succeeded',
  created_at timestamptz not null default now()
);

-- usage metering per workspace / module / day, and the audit log
create table if not exists usage_daily (
  workspace_id text not null references workspaces(id) on delete cascade,
  day date not null,
  module text not null, -- requests|jobs|deliveries|charges
  count integer not null default 0,
  primary key (workspace_id, day, module)
);
create table if not exists audit_log (
  id bigserial primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  actor text not null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_ws on audit_log (workspace_id, created_at desc);
`;

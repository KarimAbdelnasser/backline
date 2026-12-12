/** Runtime configuration, read once from the environment. */
export const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl:
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    'postgres://backline:backline@localhost:5433/backline',
  jwtSecret: process.env.JWT_SECRET || 'backline-dev-secret-change-me',
  jwtTtlSeconds: 7 * 24 * 3600,
  /** Auto-seed the demo workspace on first boot when the DB is empty. */
  seedDemo: process.env.SEED_DEMO !== 'false',
  workerEnabled: process.env.WORKER !== 'false',
  workerIntervalMs: Number(process.env.WORKER_INTERVAL_MS || 1000),
  defaultRateLimit: 120, // requests / minute / API key
  defaultMonthlyQuota: 100_000, // requests / month / API key
  jobLeaseSeconds: 30,
  webhookTimeoutMs: 5_000,
};

import { createApp } from './app';
import { config } from './config';
import { closeDb, migrate } from './db';
import { isEmpty, seedDemo, DEMO_EMAIL, DEMO_PASSWORD } from './seed';
import { startWorker, stopWorker } from './worker';

async function main(): Promise<void> {
  await migrate();
  if (config.seedDemo && (await isEmpty())) {
    const { apiKey } = await seedDemo();
    console.log(`[backline] demo workspace seeded — login ${DEMO_EMAIL} / ${DEMO_PASSWORD}, API key ${apiKey}`);
  }
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[backline] listening on http://localhost:${config.port} (health: /api/health)`);
  });
  if (config.workerEnabled) {
    startWorker();
    console.log(`[backline] worker running every ${config.workerIntervalMs}ms`);
  }
  const shutdown = () => {
    stopWorker();
    server.close(() => void closeDb().then(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('[backline] failed to start', e);
  process.exit(1);
});

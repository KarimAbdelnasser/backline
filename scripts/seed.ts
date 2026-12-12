import { closeDb, migrate } from '../src/db';
import { seedDemo, DEMO_EMAIL, DEMO_PASSWORD } from '../src/seed';

async function main(): Promise<void> {
  await migrate();
  const { workspaceId, apiKey } = await seedDemo();
  console.log('[backline] demo workspace ready');
  console.log(`  workspace : ${workspaceId}`);
  console.log(`  login     : ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log(`  API key   : ${apiKey}`);
  await closeDb();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

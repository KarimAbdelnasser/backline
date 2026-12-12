import { closeDb, migrate } from '../src/db';

migrate()
  .then(() => console.log('[backline] migrations applied'))
  .then(() => closeDb())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

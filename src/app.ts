import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import { requireApiKey } from './auth';
import { db } from './db';
import { errorHandler, h } from './errors';
import { authRouter, consoleRouter } from './modules/console';
import { keysRouter } from './modules/keys';
import { paymentsRouter, platformCharge } from './modules/payments';
import { platformEnqueue, queuesRouter } from './modules/queues';
import { platformPublish, webhooksRouter } from './modules/webhooks';

/**
 * HTTP surface:
 *  - /api/*  console APIs, JWT (Bearer) — auth, overview, keys, queues,
 *            subscribers, deliveries, payments, logs
 *  - /v1/*   platform APIs, X-Api-Key — jobs, events, charges
 *  - /api/health
 *  - static console from public/ when present (built separately), SPA fallback
 */
export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const startedAt = Date.now();
  app.get('/api/health', h(async (_req, res) => {
    let dbStatus = 'ok';
    try {
      await db().query('select 1');
    } catch {
      dbStatus = 'unavailable';
    }
    res.status(dbStatus === 'ok' ? 200 : 503).json({
      status: dbStatus === 'ok' ? 'ok' : 'degraded',
      service: 'backline',
      db: dbStatus,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      time: new Date().toISOString(),
    });
  }));

  app.use('/api', authRouter);
  app.use('/api', consoleRouter);
  app.use('/api', keysRouter);
  app.use('/api', queuesRouter);
  app.use('/api', webhooksRouter);
  app.use('/api', paymentsRouter);

  const platform = express.Router();
  platform.use(requireApiKey);
  platform.post('/jobs', h(platformEnqueue));
  platform.post('/events', h(platformPublish));
  platform.post('/charges', h(platformCharge));
  app.use('/v1', platform);

  // Unknown API routes get the structured error shape, not the SPA.
  app.use(['/api', '/v1'], (_req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'Route not found.' } });
  });

  const publicDir = path.resolve(__dirname, '..', 'public');
  if (fs.existsSync(path.join(publicDir, 'index.html'))) {
    app.use(express.static(publicDir));
    app.get('*', (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));
  } else {
    app.get('/', (_req, res) => {
      res.json({ service: 'backline', status: 'ok', console: 'not built yet (public/ is empty)', health: '/api/health' });
    });
  }

  app.use(errorHandler);
  return app;
}

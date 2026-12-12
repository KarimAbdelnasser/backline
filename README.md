# Backline

Unified backend infrastructure in one platform: **API keys** (hashed keys,
per-minute rate limits, monthly quotas), **job queues** (leases, backoff,
dead letters, replay), **webhooks** (subscribers, HMAC-signed deliveries,
retries) and **payments** (idempotent charges, capped refunds, reconciliation)
— with usage metering, an audit log and a console API, all behind one
workspace boundary.

Built by unifying four earlier projects: keyline (keys/limits), jobline
(queues), notify (webhook fan-out) and ledgerline (payments). Reused cores
are credited in code comments.

## The cross-module flow

```
POST /v1/charges (X-Api-Key + Idempotency-Key)
  → charge settles via the simulated gateway
  → publishes payment.succeeded event
  → fans out one delivery per matching subscriber
  → enqueues a webhook.dispatch job on the "webhooks" queue
  → in-process worker claims the job under lease
  → delivers each webhook signed: X-Backline-Signature: t=<unix>,v1=<hmac>
  → failures retry with exponential backoff, then dead-letter
Every step (request, job, delivery, charge) is metered per workspace/day.
```

## Run it

```bash
docker compose up -d          # Postgres 16 on localhost:5433
cp .env.example .env          # adjust if needed
npm install
npm run dev                   # tsx watch; migrates + auto-seeds demo on first boot
# or: npm run build && npm start
```

Demo login (seeded automatically when the DB is empty and `SEED_DEMO=true`,
or explicitly with `npm run seed`):

- Console: `demo@backline.dev` / `demo1234`
- API key: `bk_live_demo0000000000000000000001` (demo only — revoke before real use)

The console frontend is served from `public/` when present (SPA fallback);
API routes always return JSON.

## Try the platform API

```bash
KEY=bk_live_demo0000000000000000000001

curl -X POST localhost:4000/v1/charges \
  -H "X-Api-Key: $KEY" -H "Idempotency-Key: order-123" \
  -H 'content-type: application/json' \
  -d '{"amount":4900,"currency":"usd","customer":"cus_ada"}'
# repeat it: same charge back, deduplicated: true, no second charge

curl -X POST localhost:4000/v1/jobs -H "X-Api-Key: $KEY" \
  -H 'content-type: application/json' \
  -d '{"queue":"emails","type":"email.send","payload":{"to":"a@b.c","fail_times":1}}'

curl -X POST localhost:4000/v1/events -H "X-Api-Key: $KEY" \
  -H 'content-type: application/json' \
  -d '{"type":"order.created","payload":{"orderId":"ord_1"}}'
```

Amounts are integer minor units (cents). Verify a webhook signature as
`HMAC_SHA256(secret, "<t>.<raw body>")` and compare to `v1` in the
`X-Backline-Signature` header, rejecting timestamps older than 5 minutes.

## API

Console (JWT `Authorization: Bearer …`):

| Route | Notes |
|---|---|
| `POST /api/auth/signup` `{email,password,name}` | → `{token,user,workspace}` |
| `POST /api/auth/login` `{email,password}` | → `{token,user,workspace}` |
| `GET /api/overview` | usage totals, 14-day series, quotas |
| `GET/POST /api/keys`, `DELETE /api/keys/:id` | POST returns `key.secret` once |
| `GET/POST /api/queues`, `GET /api/queues/:id/jobs`, `POST /api/jobs/:id/replay` | |
| `GET/POST /api/subscribers`, `DELETE /api/subscribers/:id`, `GET /api/deliveries` | |
| `GET /api/payments/charges`, `POST /api/payments/charges/:id/refund` `{amount?}` | omit amount = full remaining |
| `GET /api/payments/reconciliation` | engine vs provider ledger diff |
| `GET /api/logs`, `GET /api/health` | audit log / liveness |

Platform (`X-Api-Key` header; rate-limit + quota headers on every response,
429 `rate_limited` / `quota_exceeded` when exceeded):

| Route | Notes |
|---|---|
| `POST /v1/jobs` `{queue,payload,type?,maxAttempts?,delaySeconds?}` | queue auto-created |
| `POST /v1/events` `{type,payload}` | fans out to subscribers |
| `POST /v1/charges` `{amount,currency,customer}` + `Idempotency-Key` | |

All errors are `{ "error": { "code": "…", "message": "…" } }`.

## Tests

```bash
npm test
```

No external Postgres needed: tests inject PGlite (real Postgres compiled to
WASM) so production SQL runs verbatim — including the `FOR UPDATE SKIP
LOCKED` job claim. Covered: idempotent charges, 429 rate limiting, lease
exclusivity, the full charge → event → job → signed-webhook flow against a
local receiver (signature verified, tampering rejected), the refund cap,
reconciliation and the console contract.

## Layout

```
src/
  config.ts  db.ts  migrations.ts  errors.ts  validate.ts  util.ts
  auth.ts        scrypt passwords, HS256 JWT, API-key consume (rate+quota)
  metering.ts    usage_daily counters + audit log
  worker.ts      in-process worker loop (jobs + delivery sweep)
  seed.ts        demo workspace
  app.ts         route wiring + static console
  modules/       keys · queues · webhooks · payments · console
scripts/         migrate, seed
test/            node:test suite (PGlite)
```

Runtime dependencies are just `express` and `pg`.

## Architecture

```mermaid
flowchart LR
  Dev[Developer app] -->|X-Api-Key| API[Backline API]
  Console[Developer console] -->|JWT| API
  API --> Keys[API keys + limits]
  API --> Queues[Job queues]
  API --> Hooks[Webhooks]
  API --> Pay[Payments]
  Pay -->|payment.succeeded| Hooks
  Hooks -->|webhook.dispatch job| Queues
  Queues --> Worker[In-process worker]
  Worker -->|signed POST| Subs[Subscribers]
  API --> PG[(Postgres)]
  API --> Meter[Usage metering + audit]
```

## SDK

Zero-dependency JS client in `sdk/client.js`, runnable example in
`examples/quickstart.js`:

```js
const { Backline } = require('./sdk/client');
const bl = new Backline({ apiKey: process.env.BACKLINE_API_KEY });
const charge = await bl.charges.create(
  { amount: 4900, currency: 'usd', customer: 'cus_ada' },
  { idempotencyKey: 'order-123' });
await bl.jobs.enqueue('emails', 'email.send', { to: 'ada@example.com' });
await bl.events.publish('user.signed_up', { userId: 'u_123' });
```

Webhook receivers verify with `Backline.verifyWebhook(secret, rawBody, header)`.

## Screenshots

![Auth](docs/screenshots/auth.png)
![Overview](docs/screenshots/overview-dark.png)
![Payments](docs/screenshots/payments.png)

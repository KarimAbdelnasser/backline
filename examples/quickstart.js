// Backline quickstart: charge -> event -> job -> signed webhook, all metered.
// Run the server first (npm run dev), then: node examples/quickstart.js
const { Backline } = require('../sdk/client');

async function main() {
  const bl = new Backline({
    apiKey: process.env.BACKLINE_API_KEY || 'bk_live_demo0000000000000000000001',
    baseUrl: process.env.BACKLINE_URL || 'http://localhost:4000',
  });

  const charge = await bl.charges.create(
    { amount: 4900, currency: 'usd', customer: 'cus_ada' },
    { idempotencyKey: 'order-' + Date.now() });
  console.log('charge:', charge);

  const job = await bl.jobs.enqueue('emails', 'email.send', { to: 'ada@example.com' });
  console.log('job:', job);

  const event = await bl.events.publish('user.signed_up', { userId: 'u_123' });
  console.log('event:', event);
}

main().catch((e) => { console.error(e.code || '', e.message); process.exit(1); });

// Create renewal payment links (or charge saved cards) for subscriptions ending within 3 days:
//   npm run billing          (the app must be running)
// Writes data/outbox/billing-*.txt and emails the owner only when a Resend key is set.
const base = (process.env.APP_LOCAL_URL || 'http://localhost:3000').replace(/\/+$/, '');
const headers = {};
if (process.env.CRON_SECRET) headers.authorization = `Bearer ${process.env.CRON_SECRET}`;
let res;
try {
  res = await fetch(`${base}/api/cron/billing`, { method: 'POST', headers });
} catch {
  console.error(`Could not reach ${base}. Start the app first (npm run dev), or set APP_LOCAL_URL.`);
  process.exit(1);
}
console.log(res.status, await res.text());
process.exit(res.ok ? 0 : 1);

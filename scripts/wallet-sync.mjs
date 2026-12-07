// Drain the Google Wallet retry queue (and pending wallet messages) from the command line while the app runs:
//   WALLET_CRON_SECRET=anything npm run wallet:sync
// (the running app must have the same WALLET_CRON_SECRET in its environment)
const base = (process.env.APP_LOCAL_URL || 'http://localhost:3000').replace(/\/+$/, '');
const secret = process.env.WALLET_CRON_SECRET;
if (!secret) {
  console.error('Set WALLET_CRON_SECRET (same value as the running app).');
  process.exit(1);
}
const res = await fetch(`${base}/api/wallet/sync`, { method: 'POST', headers: { 'x-cron-secret': secret } });
console.log(res.status, await res.text());
process.exit(res.ok ? 0 : 1);

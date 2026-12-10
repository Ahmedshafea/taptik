// Produce the daily digest for every shop, from one command, while the app is running:
//   npm run digest                 (yesterday)
//   npm run digest -- 2026-12-05   (a specific day, forces a re-run)
// It always writes data/outbox/<day>-<shop>.txt and .html. It emails the owner when the
// platform mail account (Gmail SMTP) is set in the admin settings or SMTP_USER/SMTP_PASS.
const base = (process.env.APP_LOCAL_URL || 'http://localhost:3000').replace(/\/+$/, '');
const day = process.argv[2];
const headers = {};
if (process.env.CRON_SECRET) headers.authorization = `Bearer ${process.env.CRON_SECRET}`;
const url = `${base}/api/cron/digest${day ? `?day=${encodeURIComponent(day)}&force=1` : ''}`;
let res;
try {
  res = await fetch(url, { method: 'POST', headers });
} catch {
  console.error(`Could not reach ${base}. Start the app first (npm run dev), or set APP_LOCAL_URL.`);
  process.exit(1);
}
console.log(res.status, await res.text());
process.exit(res.ok ? 0 : 1);

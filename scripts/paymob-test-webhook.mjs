// Send a signed TEST callback to the running app, the way Paymob would, to try the webhook offline.
//   node scripts/paymob-test-webhook.mjs <special_reference> [amount_cents] [currency] [--bad]
// Reads the locally generated test secret from data/app.db (or PAYMOB_TEST_HMAC_SECRET).
// It only works while the app is in test mode (no live Paymob keys saved).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';

const [ref, cents, currency = 'EGP'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const bad = process.argv.includes('--bad');
if (!ref) {
  console.error('usage: node scripts/paymob-test-webhook.mjs <special_reference> [amount_cents] [currency] [--bad]');
  process.exit(1);
}
const root = process.cwd();
let secret = process.env.PAYMOB_TEST_HMAC_SECRET;
if (!secret) {
  const SQL = await initSqlJs({ wasmBinary: fs.readFileSync(path.join(root, 'node_modules/sql.js/dist/sql-wasm.wasm')) });
  const db = new SQL.Database(fs.readFileSync(path.join(root, 'data/app.db')));
  const r = db.exec("select value from platform_settings where key = 'paymob_test_hmac_secret'");
  secret = r[0]?.values[0][0];
  const p = db.exec('select amount_cents, currency from payments where special_reference = ' + JSON.stringify(ref).replace(/"/g, "'"));
  if (!cents && p[0]) process.argv.push(String(p[0].values[0][0]));
}
if (!secret) {
  console.error('No test secret yet: open the Billing page once so the app creates it.');
  process.exit(1);
}
const amount = Number(cents || process.argv[process.argv.length - 1]);
const obj = {
  id: Math.floor(Math.random() * 1e9), pending: false, amount_cents: amount, success: true, is_auth: false, is_capture: false,
  is_standalone_payment: true, is_voided: false, is_refunded: false, is_3d_secure: true, integration_id: 0,
  has_parent_transaction: false, order: { id: 'test-' + ref.slice(-8), merchant_order_id: ref },
  created_at: new Date().toISOString().replace('Z', ''), currency, error_occured: false, owner: 0,
  source_data: { pan: '2346', type: 'card', sub_type: 'MasterCard' },
};
const fields = ['amount_cents','created_at','currency','error_occured','has_parent_transaction','id','integration_id','is_3d_secure','is_auth','is_capture','is_refunded','is_standalone_payment','is_voided','order.id','owner','pending','source_data.pan','source_data.sub_type','source_data.type','success'];
const get = (o, k) => k.split('.').reduce((a, x) => (a == null ? a : a[x]), o);
const str = fields.map((f) => String(get(obj, f) ?? '')).join('');
let hmac = crypto.createHmac('sha512', secret).update(str).digest('hex');
if (bad) hmac = hmac.slice(0, -4) + 'dead';
const base = (process.env.APP_LOCAL_URL || 'http://localhost:3000').replace(/\/+$/, '');
const res = await fetch(`${base}/api/paymob/webhook?hmac=${hmac}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'TRANSACTION', obj }),
});
console.log(res.status, await res.text());

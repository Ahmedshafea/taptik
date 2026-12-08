#!/usr/bin/env node
/**
 * Makes one existing account the platform admin: npm run admin:grant -- you@shop.com
 * Nothing in the app grants this by itself, so a fresh install cannot hand
 * platform powers to whoever signs up first.
 */
import { connect } from './lib-db.mjs';

const email = (process.argv[2] ?? '').trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run admin:grant -- you@example.com');
  process.exit(1);
}
const client = await connect();
try {
  const found = await client.query('select id from staff where lower(email) = $1', [email]);
  if (!found.rows.length) {
    console.error(`No staff row for ${email}.`);
    process.exit(1);
  }
  await client.query('update staff set is_platform_admin = 1, updated_at = $1 where lower(email) = $2', [new Date().toISOString(), email]);
  console.log(`Platform admin granted to ${email}.`);
} finally {
  await client.end();
}

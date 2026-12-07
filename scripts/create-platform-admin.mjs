#!/usr/bin/env node
/**
 * Creates the admin-only account that runs the platform:
 *   npm run admin:create -- you@example.com
 * It gets a placeholder merchant (slug platform-console) so it sees only /admin,
 * and a random temporary password printed once. Change it after signing in
 * (Security & password). Fails if the email already has an account.
 */
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { connect } from './lib-db.mjs';

const email = (process.argv[2] ?? '').trim().toLowerCase();
if (!email.includes('@')) {
  console.error('Usage: npm run admin:create -- you@example.com');
  process.exit(1);
}
const id = () => randomUUID();
const now = new Date().toISOString();
const password = randomBytes(12).toString('base64url');
const salt = randomBytes(16).toString('hex');
const hash = `scrypt$16384$${salt}$${scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex')}`;

const client = await connect();
try {
  if ((await client.query('select 1 from users where lower(email) = $1', [email])).rows.length) {
    console.error(`${email} already has an account. Use npm run admin:grant -- ${email} instead.`);
    process.exit(1);
  }
  const userId = id();
  await client.query('begin');
  await client.query('insert into users (id, email, password_hash, full_name, created_at) values ($1,$2,$3,$4,$5)', [userId, email, hash, 'Platform admin', now]);
  let merchant = (await client.query("select id from merchants where slug = 'platform-console'")).rows[0];
  if (!merchant) {
    merchant = { id: id() };
    await client.query(
      `insert into merchants (id, name, slug, country, currency, email, timezone, onboarding_completed, created_at, updated_at)
       values ($1, 'إدارة المنصة', 'platform-console', 'EG', 'EGP', $2, 'Africa/Cairo', 1, $3, $3)`,
      [merchant.id, email, now]
    );
  }
  await client.query(
    `insert into staff (id, merchant_id, user_id, email, full_name, role, status, is_platform_admin, invite_token, accepted_at, created_at, updated_at)
     values ($1, $2, $3, $4, 'Platform admin', 'owner', 'active', 1, $5, $6, $6, $6)`,
    [id(), merchant.id, userId, email, id(), now]
  );
  await client.query('commit');
  console.log(`Admin account created: ${email}\nTemporary password: ${password}`);
} catch (error) {
  await client.query('rollback').catch(() => {});
  throw error;
} finally {
  await client.end();
}

/**
 * Data access layer, one file per area in src/lib/repo/. This file only gathers
 * them, so every `import { ... } from '@/lib/repo'` keeps working.
 *
 * Shop isolation: every query that touches a shop's data filters on merchant_id,
 * taken from the signed-in staff row (never from a form field), and the database
 * enforces the same rule for signed-in requests (row level security, db.ts).
 */
export * from './repo/core';
export * from './repo/users';
export * from './repo/customer-profile';
export * from './repo/merchants';
export * from './repo/branches';
export * from './repo/programs';
export * from './repo/customers';
export * from './repo/cards';
export * from './repo/platform';
export * from './repo/join';
export * from './repo/menu';
export * from './repo/orders';
export * from './repo/guest-orders';
export * from './repo/alerts';
export * from './repo/tables';
export * from './repo/plans';
export * from './repo/admin-shops';
export * from './repo/login-challenges';
export * from './repo/admins';
export * from './repo/bookings';
export * from './repo/bills';
export * from './repo/addons';
export * from './repo/offers';
export * from './repo/meals';
export * from './repo/order-offers';
export * from './repo/support';
export * from './repo/support-view';

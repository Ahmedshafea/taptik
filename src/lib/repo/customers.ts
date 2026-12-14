import { newId, one, run } from '../db';
import type { Customer } from '../types';
import { overLimit } from '../billing/entitlements';
import { isValidPhone } from '../phone';
import { RepoError, mapCustomer, ts } from './core';

/* -------------------------------------------------------------- customers */

export async function findCustomerByPhone(merchantId: string, phone: string): Promise<Customer | null> {
  const row = await one<Record<string, unknown>>('select * from customers where merchant_id = ? and phone = ?', [
    merchantId,
    phone.trim(),
  ]);
  return row ? mapCustomer(row) : null;
}

export async function createCustomer(
  merchantId: string,
  input: { fullName: string; phone: string }
): Promise<Customer> {
  // the same rule the join page shows as its example, so the two never disagree
  const shop = await one<{ country: string | null }>('select country from merchants where id = ?', [merchantId]);
  if (!isValidPhone(shop?.country ?? null, input.phone)) throw new RepoError('phone_invalid');

  const existing = await findCustomerByPhone(merchantId, input.phone);
  if (existing) throw new RepoError('customer_exists');
  if (await overLimit(merchantId, 'customers')) throw new RepoError('plan_customer_limit');

  const id = newId();
  const time = ts();
  await run(
    `insert into customers (id, merchant_id, full_name, phone, total_visits, total_spent, created_at, updated_at)
     values (?, ?, ?, ?, 0, 0, ?, ?)`,
    [id, merchantId, input.fullName.trim(), input.phone.trim(), time, time]
  );

  const created = await one<Record<string, unknown>>('select * from customers where id = ? and merchant_id = ?', [
    id,
    merchantId,
  ]);
  return mapCustomer(created as Record<string, unknown>);
}

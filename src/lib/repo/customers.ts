import { all, newId, one, run } from '../db';
import type { Card, Customer } from '../types';
import { overLimit } from '../billing/entitlements';
import { isValidPhone } from '../phone';
import { RepoError, mapCard, mapCustomer, ts } from './core';

/* -------------------------------------------------------------- customers */

export interface CustomerListCard extends Card {
  program_type: 'points' | 'stamps' | 'cashback';
  stamps_required: number | null;
}

export async function listCustomers(
  merchantId: string,
  term: string
): Promise<(Customer & { cards: CustomerListCard[] })[]> {
  const like = `%${term.trim()}%`;
  const rows = await all<Record<string, unknown>>(
    `select * from customers
     where merchant_id = ?
       and (? = '' or full_name ilike ? or phone ilike ?)
     order by created_at desc
     limit 200`,
    [merchantId, term.trim(), like, like]
  );

  const customers = rows.map(mapCustomer);
  if (customers.length === 0) return [];

  const cards = await all<Record<string, unknown>>(
    `select c.*, p.type as program_type, p.stamps_required as stamps_required
     from cards c left join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
     where c.merchant_id = ? and c.customer_id in (${customers.map(() => '?').join(', ')})
     order by c.created_at asc`,
    [merchantId, ...customers.map((customer) => customer.id)]
  );

  return customers.map((customer) => ({
    ...customer,
    cards: cards
      .filter((card) => card.customer_id === customer.id)
      .map((card) => ({
        ...mapCard(card),
        program_type: (card.program_type as CustomerListCard['program_type']) ?? 'points',
        stamps_required:
          card.stamps_required === null || card.stamps_required === undefined ? null : Number(card.stamps_required),
      })),
  }));
}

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

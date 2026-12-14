import { expect, test } from '@playwright/test';
import { DEMO, withDb } from './db';
import { signIn } from './helpers';

test.describe('customers from orders', () => {
  test('orders are matched to the person by phone however it was typed, with a page per customer', async ({ page }) => {
    const stamp = Date.now();
    const { merchantId, branchId, member } = await withDb(async (db) => {
      const row = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      const customer = (await db.query<{ phone: string; phone_key: string }>(
        'select phone, phone_key from customers where merchant_id = $1 and full_name = $2',
        [row.merchant_id, DEMO.customer]
      )).rows[0]!;
      return { merchantId: row.merchant_id, branchId: row.branch_id, member: customer };
    });
    // the member's number written two other ways, and a guest who never joined
    const digits = member.phone.replace(/\D/g, '');
    const dial = (await withDb(async (db) => (await db.query<{ country: string }>('select country from merchants where id = $1', [merchantId])).rows[0]!.country)) === 'EG' ? '20' : '966';
    const spaced = `+${dial}${digits.slice(1)}`.replace(/(\d{3})(?=\d)/g, '$1 ');
    const guestPhone = `0109${String(stamp).slice(-7)}`;
    const ids: string[] = [];
    await withDb(async (db) => {
      const add = async (phone: string, name: string, status: string, total: number, n: number) => {
        const id = `e2e-order-${stamp}-${n}`;
        ids.push(id);
        await db.query(
          `insert into orders (id, merchant_id, branch_id, order_number, mode, table_label, customer_name, customer_phone, status, total, tracking_token, created_at, updated_at)
           values ($1, $2, $3, $4, 'dine_in', '3', $5, $6, $7, $8, $9, $10, $10)`,
          [id, merchantId, branchId, 900000 + n, name, phone, status, total, `e2e-${stamp}-${n}`, new Date(Date.now() - n * 60_000).toISOString()]
        );
      };
      await add(member.phone, DEMO.customer, 'served', 120, 1);
      await add(spaced, DEMO.customer, 'served', 80, 2);
      await add(member.phone, DEMO.customer, 'cancelled', 999, 3);
      await add(guestPhone, `ضيف ${stamp}`, 'served', 55, 4);
    });
    try {
      const keys = await withDb(async (db) => (await db.query<{ customer_key: string }>('select customer_key from orders where id = any($1)', [ids])).rows);
      expect(new Set(keys.map((row) => row.customer_key)).size).toBe(2);

      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/customers');
      await expect(page.getByTestId('customer-tabs')).toBeVisible();
      await expect(page.getByTestId('customer-row').filter({ hasText: `ضيف ${stamp}` })).toBeVisible();

      // the member: both orders under one person, the cancelled one not counted as spent
      await page.getByTestId('customer-row').filter({ hasText: DEMO.customer }).getByRole('link').first().click();
      await page.waitForURL(new RegExp(`/customers/${member.phone_key}`));
      await expect(page.getByTestId('stat-orders')).toContainText('2');
      await expect(page.getByTestId('stat-spent')).toContainText('200');
      await expect(page.getByTestId('customer-order')).toHaveCount(3);
      await expect(page.getByTestId('customer-card').first()).toBeVisible();

      // the guest who never joined has a page too, with no loyalty card
      await page.goto(`/customers/${guestPhone}`);
      await expect(page.getByTestId('stat-orders')).toContainText('1');
      await expect(page.getByTestId('customer-card')).toHaveCount(0);

      // the members tab still lists loyalty members with their balances
      await page.goto('/customers?tab=members');
      await expect(page.getByTestId('customer-filters')).toBeVisible();
    } finally {
      await withDb((db) => db.query('delete from orders where id = any($1)', [ids]));
    }
  });
});

test.describe('loyalty from menu orders', () => {
  test('a served order earns once, shows on the guest page, and can be taken back', async ({ page }) => {
    const stamp = Date.now();
    const orderId = `e2e-earn-${stamp}`;
    const token = `${stamp.toString(16)}`.padStart(32, 'e');
    const setup = await withDb(async (db) => {
      const row = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      const customer = (await db.query<{ phone: string; phone_key: string }>(
        'select phone, phone_key from customers where merchant_id = $1 and full_name = $2',
        [row.merchant_id, DEMO.customer]
      )).rows[0]!;
      const program = (await db.query<{ id: string; type: string }>(
        'select id, type from programs where merchant_id = $1 and is_active = 1 order by created_at asc limit 1',
        [row.merchant_id]
      )).rows[0]!;
      const card = (await db.query<{ id: string; points: number; stamps: number; balance: string }>(
        `select c.id, c.points, c.stamps, c.balance from cards c join customers cu on cu.id = c.customer_id
          where c.merchant_id = $1 and c.program_id = $2 and cu.phone_key = $3 order by c.created_at asc limit 1`,
        [row.merchant_id, program.id, customer.phone_key]
      )).rows[0]!;
      const slug = (await db.query<{ slug: string }>('select menu_slug as slug from branches where id = $1', [row.branch_id])).rows[0]?.slug;
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, customer_phone, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, $4, 'pickup', $5, $6, 'ready', 150, $7, now(), now())`,
        [orderId, row.merchant_id, row.branch_id, 910000 + (stamp % 1000), DEMO.customer, customer.phone, token]
      );
      return { merchantId: row.merchant_id, program, card, slug };
    });
    const balance = async () =>
      withDb(async (db) => (await db.query<{ points: number; stamps: number }>('select points, stamps from cards where id = $1', [setup.card.id])).rows[0]!);
    const isStamps = setup.program.type === 'stamps';
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders');
      const card = page.locator(`#order-${orderId}`);
      await card.locator('form:has(input[name="status"][value="served"]) button').first().click();
      await expect(card).toHaveCount(0);

      // one earn for this order: a stamp, or 150 points
      const earns = await withDb(async (db) =>
        (await db.query<{ id: string; points: number; stamps: number }>(`select id, points, stamps from transactions where order_id = $1 and type = 'earn'`, [orderId])).rows
      );
      expect(earns).toHaveLength(1);
      const after = await balance();
      if (isStamps) expect(Number(after.stamps)).toBe(Number(setup.card.stamps) + 1);
      else expect(Number(after.points)).toBe(Number(setup.card.points) + Number(earns[0]!.points));

      // the guest sees it on their order page
      if (setup.slug) {
        await page.goto(`/m/${setup.slug}/order/${token}`);
        await expect(page.getByTestId('order-loyalty')).toBeVisible();
      }

      // the log offers to take it back; two taps; then it is gone and the balance is back
      await page.goto('/log');
      const row = page.locator('tr', { hasText: `#${910000 + (stamp % 1000)}` }).first();
      await expect(row).toBeVisible();
      await row.getByTestId('reverse-open').click();
      await row.getByTestId('reverse-confirm').click();
      await expect(page.getByTestId('reverse-msg')).toBeVisible();
      const back = await balance();
      expect(Number(back.stamps)).toBe(Number(setup.card.stamps));
      expect(Number(back.points)).toBe(Number(setup.card.points));
      const refunds = await withDb(async (db) =>
        (await db.query(`select id from transactions where reverses_id = $1`, [earns[0]!.id])).rows
      );
      expect(refunds).toHaveLength(1);
    } finally {
      await withDb(async (db) => {
        await db.query(`delete from transactions where reverses_id in (select id from transactions where order_id = $1)`, [orderId]);
        await db.query(`delete from transactions where order_id = $1`, [orderId]);
        await db.query(`delete from orders where id = $1`, [orderId]);
        await db.query(`update cards set points = $2, stamps = $3, balance = $4 where id = $1`, [setup.card.id, setup.card.points, setup.card.stamps, setup.card.balance]);
      });
    }
  });

  test('a reversal never drives the balance below zero and alerts the owner', async ({ page }) => {
    const stamp = Date.now();
    const orderId = `e2e-short-${stamp}`;
    const { merchantId, cardId, saved } = await withDb(async (db) => {
      const row = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      const customer = (await db.query<{ phone: string }>('select phone from customers where merchant_id = $1 and full_name = $2', [row.merchant_id, DEMO.customer])).rows[0]!;
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, customer_phone, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, $4, 'pickup', $5, $6, 'served', 90, $7, now(), now())`,
        [orderId, row.merchant_id, row.branch_id, 920000 + (stamp % 1000), DEMO.customer, customer.phone, `e2e-short-${stamp}`]
      );
      const c = (await db.query<{ id: string; points: number; stamps: number; balance: string }>(
        `select c.id, c.points, c.stamps, c.balance from cards c join customers cu on cu.id = c.customer_id
          join programs p on p.id = c.program_id and p.is_active = 1
         where cu.full_name = $1 and c.merchant_id = $2 order by p.created_at asc limit 1`,
        [DEMO.customer, row.merchant_id]
      )).rows[0]!;
      return { merchantId: row.merchant_id, cardId: c.id, saved: c };
    });
    try {
      await withDb(async (db) => {
        await db.query(
          `insert into transactions (id, merchant_id, card_id, type, amount, points, stamps, note, order_id, created_at, points_after, stamps_after)
           values ($1, $2, $3, 'earn', 90, 90, 1, $5, $4, now(), 0, 0)`,
          [`e2e-tx-${stamp}`, merchantId, cardId, orderId, `e2e-short-${stamp}`]
        );
        // the customer already spent it all
        await db.query('update cards set points = 0, stamps = 0 where id = $1', [cardId]);
      });
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/log');
      const row = page.locator('tr', { hasText: `e2e-short-${stamp}` }).first();
      await row.getByTestId('reverse-open').click();
      await row.getByTestId('reverse-confirm').click();
      await expect(page.getByTestId('reverse-msg')).toBeVisible();
      const now = await withDb(async (db) => (await db.query<{ points: number; stamps: number }>('select points, stamps from cards where id = $1', [cardId])).rows[0]!);
      expect(Number(now.points)).toBe(0);
      expect(Number(now.stamps)).toBe(0);
      const alerts = await withDb(async (db) => (await db.query('select id from alerts where dedupe_key = $1', [`refund-shortfall:e2e-tx-${stamp}`])).rows);
      expect(alerts).toHaveLength(1);
      // a second take-back is refused: no button left on that row
      await page.goto('/log');
      await expect(page.locator('tr', { hasText: `e2e-short-${stamp}` }).first().getByTestId('reverse-open')).toHaveCount(0);
    } finally {
      await withDb(async (db) => {
        await db.query(`delete from transactions where reverses_id = $1 or id = $1`, [`e2e-tx-${stamp}`]);
        await db.query(`delete from orders where id = $1`, [orderId]);
        await db.query(`delete from alerts where dedupe_key = $1`, [`refund-shortfall:e2e-tx-${stamp}`]);
        await db.query(`update cards set points = $2, stamps = $3, balance = $4 where id = $1`, [cardId, saved.points, saved.stamps, saved.balance]);
      });
    }
  });
});

test.describe('orders board fixes', () => {
  test('cancel from the actions menu really cancels', async ({ page }) => {
    const id = `e2e-cancel-${Date.now()}`;
    await withDb(async (db) => {
      const row = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, 930001, 'pickup', 'e2e', 'preparing', 10, md5($1), now(), now())`,
        [id, row.merchant_id, row.branch_id]
      );
    });
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders');
      const card = page.locator(`#order-${id}`);
      await card.locator('button[aria-haspopup="menu"]').click();
      await card.locator('form:has(input[name="status"][value="cancelled"]) button').click();
      await expect(card).toHaveCount(0);
      const status = await withDb(async (db) => (await db.query<{ status: string }>('select status from orders where id = $1', [id])).rows[0]!.status);
      expect(status).toBe('cancelled');
    } finally {
      await withDb((db) => db.query('delete from orders where id = $1', [id]));
    }
  });
});

test.describe('offers for some customers', () => {
  test('a first-order discount goes to a new number only, in the cart and on the order', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    await withDb((db) => db.query(`delete from rate_limits`));
    const tag = Date.now().toString(36);
    const offerName = `أول طلب ${tag}`;
    const newPhone = `0559${String(Date.now()).slice(-6)}`;
    const regular = `0558${String(Date.now()).slice(-6)}`;
    const pastId = `e2e-past-${tag}`;
    // the regular already had an order served
    await withDb(async (db) => {
      const branch = (await db.query<{ id: string }>('select id from branches where menu_slug = $1', [DEMO.menuSlug])).rows[0]!.id;
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, customer_phone, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, 950001, 'pickup', 'regular', $4, 'served', 40, md5($1), $5, $5)`,
        [pastId, merchantId, branch, regular, new Date(Date.now() - 5 * 86_400_000).toISOString()]
      );
    });
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/offers');
      await page.getByTestId('offer-type-first_order').click();
      const form = page.getByTestId('order-offer-form-order_discount');
      await expect(form.locator('input[name=audience][value=first_order]')).toBeChecked();
      await form.locator('input[name=name]').fill(offerName);
      await form.locator('input[name=min_subtotal]').fill('0');
      await form.locator('input[name=value]').fill('20');
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), form.getByRole('button', { name: 'اعمل العرض' }).click()]);
      await expect(page.getByTestId('order-offer-card').filter({ hasText: offerName }).getByTestId('order-offer-audience')).toBeVisible();

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      // shown to everyone, marked as first order
      await expect(guest.getByTestId('offer-card').filter({ hasText: offerName })).toContainText('لأول طلب');
      await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await guest.getByRole('button', { name: 'استلام' }).click();
      await expect(guest.getByTestId('cart-order-discount')).toHaveCount(0);
      await expect(guest.getByTestId('phone-offers-hint')).toBeVisible();
      const phone = guest.locator('input[name=customer_phone]');
      // a number that ordered before: no discount
      await phone.fill(regular);
      await guest.waitForTimeout(1200);
      await expect(guest.getByTestId('cart-order-discount')).toHaveCount(0);
      // a new number: the discount shows, and the order is charged with it
      await phone.fill(newPhone);
      await expect(guest.getByTestId('cart-order-discount')).toBeVisible();
      await guest.locator('input[name=customer_name]').fill('ضيف جديد');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      const placed = await withDb(async (db) =>
        (await db.query<{ order_offer_name: string | null; order_discount: string }>(
          `select order_offer_name, order_discount from orders where merchant_id = $1 and customer_phone = $2 order by created_at desc limit 1`,
          [merchantId, newPhone]
        )).rows[0]!
      );
      expect(placed.order_offer_name).toBe(offerName);
      expect(Number(placed.order_discount)).toBeGreaterThan(0);
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where merchant_id = $1 and name_ar = $2', [merchantId, offerName]);
        await db.query('delete from orders where id = $1 or (merchant_id = $2 and customer_phone = $3)', [pastId, merchantId, newPhone]);
      });
    }
  });
});

test.describe('balance expiry', () => {
  test('a balance left untouched past the program months expires in the daily run; an active one stays', async ({ page, request }) => {
    const tag = Date.now().toString(36);
    const setup = await withDb(async (db) => {
      const merchantId = (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id;
      const program = (await db.query<{ id: string; points_expire_months: number | null }>(
        `select id, points_expire_months from programs where merchant_id = $1 and type = 'points' and is_active = 1 order by created_at asc limit 1`,
        [merchantId]
      )).rows[0]!;
      const customerId = `e2e-exp-cu-${tag}`;
      const oldCard = `e2e-exp-old-${tag}`;
      const freshCard = `e2e-exp-new-${tag}`;
      const twoYears = new Date(Date.now() - 2 * 365 * 86_400_000).toISOString();
      for (const [id, when, code] of [[oldCard, twoYears, 'a'], [freshCard, new Date().toISOString(), 'b']] as const) {
        await db.query(`insert into customers (id, merchant_id, full_name, phone, created_at, updated_at) values ($1, $2, 'e2e expiry', $3, $4, $4)`, [
          `${customerId}-${code}`,
          merchantId,
          `055${code === 'a' ? 7 : 6}${String(Date.now()).slice(-6)}`,
          twoYears,
        ]);
        await db.query(
          `insert into cards (id, merchant_id, customer_id, program_id, card_number, card_code, points, stamps, status, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, 70, 0, 'active', $7, $7)`,
          [id, merchantId, `${customerId}-${code}`, program.id, `E2E${tag}${code}`.slice(0, 20), (Date.now().toString(16) + code + '0'.repeat(32)).slice(0, 32).replace(/[^a-f0-9]/g, 'f'), when]
        );
      }
      return { merchantId, program, customerId, oldCard, freshCard };
    });
    try {
      // the owner sets 12 months in the program
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto(`/programs/${setup.program.id}`);
      await page.getByTestId('points-expiry').selectOption('12');
      await page.getByRole('button', { name: /حفظ/ }).first().click();
      await expect.poll(async () => withDb(async (db) => (await db.query<{ m: number | null }>('select points_expire_months as m from programs where id = $1', [setup.program.id])).rows[0]!.m)).toBe(12);

      const run = await request.get('/api/cron/expiry');
      expect(run.status()).toBe(200);
      const cards = await withDb(async (db) => (await db.query<{ id: string; points: number }>('select id, points from cards where id = any($1)', [[setup.oldCard, setup.freshCard]])).rows);
      expect(Number(cards.find((c) => c.id === setup.oldCard)!.points)).toBe(0);
      expect(Number(cards.find((c) => c.id === setup.freshCard)!.points)).toBe(70);
      const rows = await withDb(async (db) => (await db.query<{ points: number }>(`select points from transactions where card_id = $1 and type = 'expire'`, [setup.oldCard])).rows);
      expect(rows.map((r) => Number(r.points))).toEqual([-70]);

      // the customer with a balance sees the day it would expire
      const code = await withDb(async (db) => (await db.query<{ card_code: string }>('select card_code from cards where id = $1', [setup.freshCard])).rows[0]!.card_code);
      await page.goto(`/card/${code}`);
      await expect(page.getByTestId('card-expiry')).toBeVisible();
    } finally {
      await withDb(async (db) => {
        await db.query('update programs set points_expire_months = $2 where id = $1', [setup.program.id, setup.program.points_expire_months]);
        await db.query('delete from transactions where card_id = any($1)', [[setup.oldCard, setup.freshCard]]);
        await db.query('delete from wallet_sync_queue where card_id = any($1)', [[setup.oldCard, setup.freshCard]]);
        await db.query('delete from cards where id = any($1)', [[setup.oldCard, setup.freshCard]]);
        await db.query('delete from customers where id = any($1)', [[`${setup.customerId}-a`, `${setup.customerId}-b`]]);
      });
    }
  });
});

test.describe('guest order fixes', () => {
  const merchantOf = async () =>
    withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!);
  const addLatte = async (guest: import('@playwright/test').Page) => {
    await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
    await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
    await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
  };

  test('two different people ordering pickup from the same phone get two orders', async ({ browser }) => {
    const merchant = await merchantOf();
    await withDb((db) => db.query('delete from rate_limits'));
    const tag = String(Date.now()).slice(-6);
    const people = [
      { name: `أحمد ${tag}`, phone: `0554${tag}` },
      { name: `منى ${tag}`, phone: `0553${tag}` },
    ];
    const guest = await browser.newPage();
    try {
      for (const person of people) {
        await guest.goto(`/m/${DEMO.menuSlug}`);
        await addLatte(guest);
        await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
        await guest.getByRole('button', { name: 'استلام' }).click();
        await guest.locator('input[name=customer_name]').fill(person.name);
        await guest.locator('input[name=customer_phone]').fill(person.phone);
        await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      }
      const rows = await withDb(async (db) =>
        (await db.query<{ customer_name: string }>(`select customer_name from orders where merchant_id = $1 and customer_phone = any($2)`, [merchant.id, people.map((p) => p.phone)])).rows
      );
      expect(rows.map((r) => r.customer_name).sort()).toEqual(people.map((p) => p.name).sort());
    } finally {
      await guest.close();
      await withDb((db) => db.query(`delete from orders where merchant_id = $1 and customer_phone = any($2)`, [merchant.id, people.map((p) => p.phone)]));
    }
  });

  test('outside opening hours the menu can be browsed but no order is sent', async ({ page }) => {
    const merchant = await merchantOf();
    const zone = merchant.timezone || 'Africa/Cairo';
    const clockIn = (hoursAhead: number) => {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(Date.now() + hoursAhead * 3_600_000));
      return `${parts.find((p) => p.type === 'hour')!.value}:${parts.find((p) => p.type === 'minute')!.value}`;
    };
    const settings = JSON.parse(merchant.app_settings || '{}');
    const closed = { ...settings, menu: { ...(settings.menu ?? {}), ordersEnabled: true, opensAt: clockIn(2), closesAt: clockIn(3) } };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(closed), merchant.id]));
    try {
      await page.goto(`/m/${DEMO.menuSlug}`);
      await addLatte(page);
      await expect(page.getByTestId('closed-now')).toBeVisible();
      await expect(page.getByRole('button', { name: /كمّل الطلب/ }).first()).toBeDisabled();
    } finally {
      await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]));
    }
  });
});

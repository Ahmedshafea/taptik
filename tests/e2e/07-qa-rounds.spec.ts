import { expect, test } from '@playwright/test';
import { DEMO, newId, withDb } from './db';
import { fillGroup, signIn } from './helpers';

test.describe('email settings', () => {
  test('the owner turns the digest email off and picks its hour; the hourly run waits for that hour', async ({ page, request }) => {
    const merchant = await withDb(async (db) =>
      (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!
    );
    const zone = merchant.timezone || 'Africa/Cairo';
    const hourNow = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    const emailOf = async () => withDb(async (db) => JSON.parse((await db.query<{ s: string }>('select app_settings as s from merchants where id = $1', [merchant.id])).rows[0]!.s || '{}').email);
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/settings');
      await page.getByTestId('settings-tabs').getByRole('link', { name: 'الإيميلات' }).click();
      await page.getByTestId('digest-enabled').uncheck();
      // an hour still to come today (or the last one, late at night)
      const later = Math.min(hourNow + 1, 23);
      await page.getByTestId('digest-hour').selectOption(String(later));
      await page.getByTestId('email-settings').getByRole('button', { name: 'حفظ' }).click();
      await page.waitForURL(/saved=1/);
      expect(await emailOf()).toEqual({ digestEnabled: false, digestHour: later });

      if (later > hourNow) {
        await withDb((db) => db.query('delete from digests where merchant_id = $1', [merchant.id]));
        const early = await request.get('/api/cron/digest-hourly/3');
        expect(early.status()).toBe(200);
        expect((await early.json()).results.some((r: { merchantId: string }) => r.merchantId === merchant.id)).toBe(false);
      }
      // once its hour has come the digest is made (kept for the dashboard; no email: turned off)
      const settings = JSON.parse(merchant.app_settings || '{}');
      await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify({ ...settings, email: { digestEnabled: false, digestHour: 0 } }), merchant.id]));
      const due = await request.get('/api/cron/digest-hourly/3');
      const mine = (await due.json()).results.find((r: { merchantId: string }) => r.merchantId === merchant.id);
      expect(mine).toBeTruthy();
      expect(mine.status).not.toBe('sent');
    } finally {
      await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]));
    }
  });
});

test.describe('qa round 3', () => {
  const merchantRow = async () =>
    withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!);
  const openCartWithLatte = async (guest: import('@playwright/test').Page) => {
    await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
    await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
    await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
  };

  test('an offer set to another day of the week waits for its day', async ({ page }) => {
    const merchant = await merchantRow();
    const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: merchant.timezone || 'Africa/Cairo' }).format(new Date()) + 'T12:00:00Z').getUTCDay();
    const otherDay = (today + 2) % 7;
    const name = `عرض يوم ${Date.now().toString(36)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/offers');
      await page.getByTestId('offer-type-order_discount').click();
      const form = page.getByTestId('order-offer-form-order_discount');
      await form.locator('input[name=name]').fill(name);
      await form.locator('input[name=min_subtotal]').fill('0');
      await form.locator('input[name=value]').fill('10');
      await form.getByTestId('offer-weekdays').locator(`input[value="${otherDay}"]`).check({ force: true });
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), form.getByRole('button', { name: 'اعمل العرض' }).click()]);
      const card = page.getByTestId('order-offer-card').filter({ hasText: name });
      await expect(card).toHaveAttribute('data-state', 'other_day');
      const stored = await withDb(async (db) => (await db.query<{ weekdays: string }>('select weekdays from order_offers where merchant_id = $1 and name_ar = $2', [merchant.id, name])).rows[0]!.weekdays);
      expect(stored).toBe(String(otherDay));
      // moved to today, it is on
      await withDb((db) => db.query('update order_offers set weekdays = $3 where merchant_id = $1 and name_ar = $2', [merchant.id, name, String(today)]));
      await page.reload();
      await expect(page.getByTestId('order-offer-card').filter({ hasText: name })).toHaveAttribute('data-state', 'live');
    } finally {
      await withDb((db) => db.query('delete from order_offers where merchant_id = $1 and name_ar = $2', [merchant.id, name]));
    }
  });

  test('delivery goes only to the listed areas, at each area fee', async ({ page, browser }) => {
    const merchant = await merchantRow();
    const settings = JSON.parse(merchant.app_settings || '{}');
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify({ ...settings, menu: { ...(settings.menu ?? {}), ordersEnabled: true, deliveryEnabled: true, deliveryFee: 15, deliveryMin: 0, opensAt: '', closesAt: '' } }), merchant.id]));
    const phone = `0552${String(Date.now()).slice(-6)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders/settings');
      const zones = page.getByTestId('delivery-zones');
      await zones.getByTestId('zone-add').click();
      await zones.getByTestId('zone-row').nth(0).locator('input').nth(0).fill('العليا');
      await zones.getByTestId('zone-row').nth(0).locator('input').nth(1).fill('12');
      await zones.getByTestId('zone-add').click();
      await zones.getByTestId('zone-row').nth(1).locator('input').nth(0).fill('الملز');
      await zones.getByTestId('zone-row').nth(1).locator('input').nth(1).fill('20');
      await page.getByTestId('orders-settings').getByRole('button', { name: /حفظ/ }).first().click();
      await expect.poll(async () => (await merchantRow()).app_settings?.includes('الملز')).toBe(true);

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await openCartWithLatte(guest);
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await guest.getByRole('button', { name: 'دليفري' }).click();
      await guest.getByTestId('delivery-zone').selectOption('الملز');
      await guest.locator('input[name=customer_name]').fill('ضيف المنطقة');
      await guest.locator('input[name=customer_phone]').fill(phone);
      await guest.locator('input[name=delivery_street]').fill('شارع 10 عمارة 4');
      await guest.locator('input[name=delivery_floor]').fill('الدور 2 شقة 5');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await guest.close();
      const fee = await withDb(async (db) => (await db.query<{ delivery_fee: string }>('select delivery_fee from orders where merchant_id = $1 and customer_phone = $2', [merchant.id, phone])).rows[0]!.delivery_fee);
      expect(Number(fee)).toBe(20);
    } finally {
      await withDb(async (db) => {
        await db.query('delete from orders where merchant_id = $1 and customer_phone = $2', [merchant.id, phone]);
        await db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]);
      });
    }
  });

  test('the back button closes the cart and keeps it; a card opened on this phone is offered again', async ({ page }) => {
    await page.goto(`/m/${DEMO.menuSlug}`);
    await openCartWithLatte(page);
    await expect(page.getByRole('button', { name: /كمّل الطلب/ }).first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/m/${DEMO.menuSlug}`));
    await expect(page.getByRole('button', { name: /كمّل الطلب/ })).toHaveCount(0);
    await page.getByRole('button', { name: /عرض السلة/ }).first().click();
    await expect(page.getByRole('button', { name: /كمّل الطلب/ }).first()).toBeEnabled();

    const code = await withDb(async (db) =>
      (await db.query<{ card_code: string }>(`select c.card_code from cards c join customers cu on cu.id = c.customer_id where cu.full_name = $1 and c.card_code is not null limit 1`, [DEMO.customer])).rows[0]!.card_code
    );
    await page.goto(`/card/${code}`);
    await page.goto(`/m/${DEMO.menuSlug}`);
    await expect(page.getByTestId('saved-card')).toHaveAttribute('href', `/card/${code}`);
  });

  test('the cashier can send a customer their card link on WhatsApp', async ({ page }) => {
    await signIn(page, DEMO.cashier, DEMO.password);
    await page.goto('/cashier?q=0551000001');
    const link = page.getByTestId('send-card-whatsapp');
    await expect(link).toBeVisible();
    expect(await link.getAttribute('href')).toContain('https://wa.me/966551000001?text=');
  });
});

test.describe('sizes and types', () => {
  test('a size group made once is priced on the item; the size is the item price and its offer applies', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const groupName = `حجم ${Date.now().toString(36)}`;
    const guestName = `ضيف ${groupName}`;
    const itemName = 'لاتيه';
    const offerId = newId();
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/addons');
      const fresh = page.getByTestId('addon-new');
      if ((await fresh.getAttribute('open')) === null) await fresh.locator('summary').click();
      await fresh.getByTestId('addon-kind').locator('input[value=variants]').check();
      await fillGroup(fresh, groupName, [['صغير'], ['كبير']]);
      // the large one starts ticked for the guest
      await fresh.getByTestId('editor-row').nth(1).getByTestId('editor-default').check();
      await expect(fresh.getByTestId('addon-rule-sentence')).toContainText('واحد بس');
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before), fresh.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      expect(await withDb(async (db) => (await db.query<{ name_ar: string }>('select o.name_ar from addon_options o join addon_groups g on g.id = o.group_id where g.name_ar = $1 and o.is_default = 1', [groupName])).rows.map((row) => row.name_ar))).toEqual(['كبير']);

      // on the item: pick the group, price small 30 and large 50
      await page.goto('/menu/items');
      await page.getByText(itemName, { exact: true }).first().click();
      const variants = page.getByTestId('item-variants');
      await variants.getByTestId('add-variant-group').selectOption({ index: 1 });
      const group = variants.getByTestId('item-variant-group').filter({ hasText: groupName });
      await group.getByTestId('variant-price').nth(0).fill('30');
      await group.getByTestId('variant-price').nth(1).fill('50');
      await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      // a 20% offer on the item
      await withDb(async (db) => {
        const item = (await db.query<{ id: string }>('select id from menu_items where merchant_id = $1 and name_ar = $2 limit 1', [merchantId, itemName])).rows[0]!;
        await db.query(
          `insert into offers (id, merchant_id, name_ar, kind, value, scope, is_active, sort_order, created_at, updated_at) values ($1, $2, 'عرض الحجم', 'percent', 20, 'items', 1, 0, now()::text, now()::text)`,
          [offerId, merchantId]
        );
        await db.query('insert into offer_targets (id, merchant_id, offer_id, item_id) values ($1, $2, $3, $4)', [newId(), merchantId, offerId, item.id]);
      });

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await guest.locator('article').getByText(itemName, { exact: true }).first().click();
      const sizes = guest.getByTestId('sheet-group').filter({ hasText: groupName });
      // full prices after the offer, not "+"
      await expect(sizes.getByTestId('sheet-option').nth(1)).toContainText('40');
      await expect(sizes.getByTestId('sheet-option').nth(1)).toHaveAttribute('aria-pressed', 'true');
      await expect(guest.getByRole('button', { name: /أضف للسلة/ }).first()).toContainText('40');
      // the order is charged the same on the server
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await guest.getByRole('button', { name: 'استلام' }).click();
      await guest.locator('input[name=customer_name]').fill(guestName);
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      const line = await withDb(async (db) =>
        (await db.query<{ unit_price: string; original_price: string | null }>(
          `select i.unit_price, i.original_price from order_items i join orders o on o.id = i.order_id where o.merchant_id = $1 and o.customer_name = $2`,
          [merchantId, guestName]
        )).rows[0]!
      );
      expect(Number(line.unit_price)).toBe(40);
      expect(Number(line.original_price)).toBe(50);
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from offer_targets where offer_id = $1', [offerId]);
        await db.query('delete from offers where id = $1', [offerId]);
        await db.query('delete from addon_groups where merchant_id = $1 and name_ar = $2', [merchantId, groupName]);
        await db.query('delete from orders where merchant_id = $1 and customer_name = $2', [merchantId, guestName]);
      });
    }
  });
});

test.describe('qa round 4', () => {
  const merchantRow = async () =>
    withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null; logo_url: string | null; phone: string | null }>(`select id, timezone, app_settings, logo_url, phone from merchants where slug = 'al-waha-demo'`)).rows[0]!);
  const restore = (merchant: { id: string; app_settings: string | null }) =>
    withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]));

  test('search finds an item in any section, not just the open one', async ({ page }) => {
    await page.goto(`/m/${DEMO.menuSlug}`);
    await page.getByRole('searchbox').fill('براوني');
    await expect(page.locator('article').getByText('براوني', { exact: true }).first()).toBeVisible();
  });

  test('a cart line can have its choices changed without adding a second line', async ({ page, browser }) => {
    const merchant = await merchantRow();
    const groupName = `السكر ${Date.now().toString(36)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/addons');
      const fresh = page.getByTestId('addon-new');
      if ((await fresh.getAttribute('open')) === null) await fresh.locator('summary').click();
      await fillGroup(fresh, groupName, [['بدون سكر'], ['سكر زيادة']]);
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before), fresh.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      await page.goto('/menu/items');
      await page.getByText('لاتيه', { exact: true }).first().click();
      await page.getByTestId('item-addons').getByTestId('add-addon-group').selectOption({ label: groupName });
      await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
      await guest.getByTestId('sheet-option').filter({ hasText: 'بدون سكر' }).click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByTestId('cart-line-edit').click();
      await guest.getByTestId('sheet-option').filter({ hasText: 'بدون سكر' }).click();
      await guest.getByTestId('sheet-option').filter({ hasText: 'سكر زيادة' }).click();
      await guest.getByRole('button', { name: /احفظ التعديل/ }).first().click();
      await expect(guest.getByTestId('cart-line-edit')).toHaveCount(1);
      await expect(guest.getByText('سكر زيادة').first()).toBeVisible();
      await expect(guest.getByText('بدون سكر')).toHaveCount(0);
      await guest.close();
    } finally {
      await withDb((db) => db.query('delete from addon_groups where merchant_id = $1 and name_ar = $2', [merchant.id, groupName]));
    }
  });

  test('delivery areas are saved even when the fields were filled without typing events', async ({ page }) => {
    const merchant = await merchantRow();
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders/settings');
      const zones = page.getByTestId('delivery-zones');
      await zones.getByTestId('zone-add').click();
      const row = zones.getByTestId('zone-row').last();
      // as a browser autofill or a translation tool would: the value changes but React hears nothing
      await row.locator('input').nth(0).evaluate((el: HTMLInputElement) => { el.value = 'حي النخيل'; });
      await row.locator('input').nth(1).evaluate((el: HTMLInputElement) => { el.value = '١٨'; });
      await page.getByTestId('orders-settings').getByRole('button', { name: /حفظ/ }).first().click();
      await expect.poll(async () => JSON.parse((await merchantRow()).app_settings || '{}').menu?.deliveryZones ?? []).toContainEqual({ name: 'حي النخيل', fee: 18 });
    } finally {
      await restore(merchant);
    }
  });

  test('the owner uploads a shop logo', async ({ page }) => {
    const merchant = await merchantRow();
    // a 1x1 PNG
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/design');
      const section = page.getByTestId('shop-logo');
      await section.locator('input[type=file][name=logo]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
      await Promise.all([page.waitForURL(/saved=1/), section.getByRole('button', { name: 'ارفع اللوجو' }).click()]);
      await expect.poll(async () => (await merchantRow()).logo_url).not.toBe(merchant.logo_url);
      await expect(section.locator('img')).toBeVisible();
    } finally {
      await withDb((db) => db.query('update merchants set logo_url = $1 where id = $2', [merchant.logo_url, merchant.id]));
    }
  });

  test('a meal can be renamed from the meals page and deleted', async ({ page }) => {
    const merchant = await merchantRow();
    const mealId = newId();
    const name = `وجبة ${Date.now().toString(36)}`;
    await withDb(async (db) => {
      const section = (await db.query<{ section_id: string }>('select section_id from menu_items where merchant_id = $1 and name_ar = $2 limit 1', [merchant.id, 'لاتيه'])).rows[0]!;
      await db.query(`insert into menu_items (id, merchant_id, section_id, name_ar, price, kind, created_at, updated_at) values ($1, $2, $3, $4, 40, 'meal', now()::text, now()::text)`, [mealId, merchant.id, section.section_id, name]);
    });
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/meals');
      const card = page.locator('div').filter({ has: page.getByTestId('meal-edit') }).filter({ hasText: name }).last();
      await card.getByTestId('meal-edit').click();
      await page.getByRole('dialog').locator('input[name=name_ar]').fill(`${name} الكبيرة`);
      await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(async () => withDb(async (db) => (await db.query<{ name_ar: string }>('select name_ar from menu_items where id = $1', [mealId])).rows[0]?.name_ar)).toBe(`${name} الكبيرة`);

      await page.goto('/menu/meals');
      const again = page.locator('div').filter({ has: page.getByTestId('meal-delete') }).filter({ hasText: name }).last();
      await again.getByTestId('meal-delete').click();
      await again.getByTestId('meal-delete-confirm').click();
      await expect.poll(async () => withDb(async (db) => (await db.query('select 1 from menu_items where id = $1', [mealId])).rowCount)).toBe(0);
    } finally {
      await withDb((db) => db.query('delete from menu_items where id = $1', [mealId]));
    }
  });

  test('opening hours per day close the menu on a closed day; social links show on the menu', async ({ page, browser }) => {
    const merchant = await merchantRow();
    const zone = merchant.timezone || 'Africa/Cairo';
    const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date()) + 'T12:00:00Z').getUTCDay();
    const settings = JSON.parse(merchant.app_settings || '{}');
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify({ ...settings, menu: { ...(settings.menu ?? {}), ordersEnabled: true, opensAt: '', closesAt: '' } }), merchant.id]));
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/details');
      const week = page.getByTestId('week-hours');
      if ((await week.getAttribute('open')) === null) await week.locator('summary').click();
      await page.getByTestId('week-hours-on').check();
      // Saturday is listed first
      await week.getByTestId('week-day').nth(today === 6 ? 0 : today + 1).locator(`input[name=wh_closed_${today}]`).check();
      await page.getByTestId('socials').locator('input[name=social_instagram]').fill('@taptik.demo');
      await page.getByTestId('socials').getByRole('button', { name: /حفظ/ }).or(page.locator('form', { has: page.getByTestId('socials') }).getByRole('button', { name: /حفظ/ })).first().click();
      await expect.poll(async () => JSON.parse((await merchantRow()).app_settings || '{}').menu?.weekHours?.[today]?.closed ?? false).toBe(true);

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await expect(guest.getByTestId('menu-social').first()).toHaveAttribute('href', 'https://instagram.com/taptik.demo');
      await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.getByTestId('closed-now')).toBeVisible();
      await expect(guest.getByRole('button', { name: /كمّل الطلب/ }).first()).toBeDisabled();
      await guest.close();
    } finally {
      await restore(merchant);
    }
  });

  test('a guest reading in English sees the English shop name and branch address', async ({ page, browser, baseURL }) => {
    const merchant = await merchantRow();
    const branch = await withDb(async (db) => (await db.query<{ id: string; address_en: string | null }>('select id, address_en from branches where menu_slug = $1', [DEMO.menuSlug])).rows[0]!);
    try {
      // written straight to the table first; the save below clears the menu cache
      await withDb((db) => db.query('update branches set address_en = $1 where id = $2', ['King Fahd Road, Riyadh', branch.id]));
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/settings');
      await page.locator('input[name=name_en]').fill('Al Waha Cafe');
      if (!(await page.locator('input[name=phone]').inputValue())) await page.locator('input[name=phone]').fill('0551234567');
      await page.getByTestId('merchant-form').getByRole('button', { name: /حفظ/ }).click();
      await expect.poll(async () => JSON.parse((await merchantRow()).app_settings || '{}').menu?.nameEn).toBe('Al Waha Cafe');

      const context = await browser.newContext();
      await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', url: baseURL! }]);
      const guest = await context.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await expect(guest.getByText('Al Waha Cafe').first()).toBeVisible();
      await expect(guest.getByText('King Fahd Road, Riyadh').first()).toBeVisible();
      await context.close();
    } finally {
      await restore(merchant);
      await withDb((db) => db.query('update merchants set phone = $1 where id = $2', [merchant.phone, merchant.id]));
      await withDb((db) => db.query('update branches set address_en = $1 where id = $2', [branch.address_en, branch.id]));
    }
  });
});

test.describe('menu promo box', () => {
  test('the box lives on the offers page and, linked to an offer, shows only while that offer runs', async ({ page, browser }) => {
    const merchant = await withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!);
    const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: merchant.timezone || 'Africa/Cairo' }).format(new Date()) + 'T12:00:00Z').getUTCDay();
    const offerId = newId();
    const title = `إعلان ${Date.now().toString(36)}`;
    await withDb((db) =>
      db.query(
        `insert into order_offers (id, merchant_id, name_ar, type, min_subtotal, kind, value, modes, is_active, weekdays, created_at, updated_at)
         values ($1, $2, 'عرض الإعلان', 'order_discount', 0, 'percent', 10, 'table,pickup,delivery', 1, $3, now()::text, now()::text)`,
        [offerId, merchant.id, String((today + 2) % 7)]
      )
    );
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/details');
      await expect(page.locator('input[name=promoTitle]')).toHaveCount(0);

      await page.goto('/menu/offers');
      const box = page.getByTestId('menu-promo');
      await box.locator('input[name=promoTitle]').fill(title);
      await box.getByTestId('menu-promo-offer').selectOption(offerId);
      await Promise.all([page.waitForURL(/saved=1/), box.getByRole('button', { name: 'احفظ المربع' }).click()]);
      await expect(page.getByTestId('menu-promo-status')).toHaveAttribute('data-status', 'promoHiddenNow');

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await expect(guest.getByText(title)).toHaveCount(0);

      // the offer moved to today (saving the box again clears the menu cache): the box shows
      await withDb((db) => db.query('update order_offers set weekdays = $1 where id = $2', [String(today), offerId]));
      await page.goto('/menu/offers');
      await Promise.all([page.waitForURL(/saved=1/), page.getByTestId('menu-promo').getByRole('button', { name: 'احفظ المربع' }).click()]);
      await expect(page.getByTestId('menu-promo-status')).toHaveAttribute('data-status', 'promoShownNow');
      await guest.reload();
      await expect(guest.getByText(title).first()).toBeVisible();
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where id = $1', [offerId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]);
      });
    }
  });
});

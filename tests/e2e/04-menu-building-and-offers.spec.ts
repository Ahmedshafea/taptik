import { expect, test } from '@playwright/test';
import { DEMO, tablePath, withDb } from './db';
import { fillGroup, signIn } from './helpers';

test.describe('add-ons library', () => {
  test('a group made once shows on a whole section, keeps its limit, and a run-out add-on disappears', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const section = await withDb(async (db) =>
      (await db.query<{ id: string; name_ar: string }>(
        'select s.id, s.name_ar from menu_sections s join menu_items i on i.section_id = s.id where i.merchant_id = $1 and i.name_ar = $2 limit 1',
        [merchantId, DEMO.item]
      )).rows[0]!
    );
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const groupName = `إضافات اختبار ${Date.now().toString(36)}`;

    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/addons');
      const fresh = page.getByTestId('addon-new');
      if ((await fresh.getAttribute('open')) === null) await fresh.locator('summary').click();
      await fillGroup(fresh, groupName, [['طحينة', '5'], ['سلطة', '10'], ['بطاطس', '١٥']]);
      await fresh.getByRole('button', { name: 'أكتر من حاجة' }).click();
      await fresh.locator('input[name=max]').fill('2');
      await expect(fresh.getByTestId('addon-rule-sentence')).toContainText('لحد 2');
      await Promise.all([page.waitForURL(/\/menu\/addons\?saved=1/), fresh.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      const group = page.getByTestId('addon-group').filter({ hasText: groupName });
      await expect(group.getByTestId('addon-option')).toHaveCount(3);
      await expect(group).toContainText('لحد 2');

      // link it to the whole section
      // a group linked to nothing opens its "where it shows" panel by itself
      await expect(group.getByTestId('addon-links')).toBeVisible();
      await group.getByTestId('addon-links').locator(`input[name=section_ids][value="${section.id}"]`).check();
      await Promise.all([page.waitForURL(/\/menu\/addons\?saved=1/), group.getByTestId('addon-links').getByRole('button', { name: 'احفظ' }).click()]);
      await expect(page.getByTestId('addon-group').filter({ hasText: groupName }).getByTestId('addon-where')).toContainText(section.name_ar);

      // the guest sees it on the item, cannot pick a third, and the order carries the two picked
      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await guest.locator('article').getByText(DEMO.item).first().click();
      const sheetGroup = guest.getByTestId('sheet-group').filter({ hasText: groupName });
      await expect(sheetGroup).toContainText('اختار لحد 2');
      await sheetGroup.getByTestId('sheet-option').filter({ hasText: 'طحينة' }).click();
      await sheetGroup.getByTestId('sheet-option').filter({ hasText: 'بطاطس' }).click();
      await sheetGroup.getByTestId('sheet-option').filter({ hasText: 'سلطة' }).click();
      await expect(sheetGroup.getByTestId('sheet-option').filter({ hasText: 'سلطة' })).toHaveAttribute('aria-checked', 'false');
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف الإضافات');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      const picked = await withDb(async (db) =>
        (await db.query<{ option_name: string; price_delta: number }>(
          `select option_name, price_delta::float as price_delta from order_item_options
            where order_id = (select id from orders where merchant_id = $1 order by created_at desc limit 1) and group_name = $2 order by option_name`,
          [merchantId, groupName]
        )).rows
      );
      expect(picked).toEqual([
        { option_name: 'بطاطس', price_delta: 15 },
        { option_name: 'طحينة', price_delta: 5 },
      ]);

      // salad runs out: it leaves the guest menu
      await page.goto('/menu/addons');
      const card = page.getByTestId('addon-group').filter({ hasText: groupName });
      await card.getByTestId('addon-edit').locator('summary').click();
      const salad = card.getByTestId('editor-row').filter({ has: page.locator('input[value="سلطة"]') });
      await salad.getByTestId('editor-available').click();
      await Promise.all([page.waitForURL(/\/menu\/addons\?saved=1/), card.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      await expect(page.getByTestId('addon-group').filter({ hasText: groupName }).getByTestId('addon-option').filter({ hasText: 'سلطة' })).toHaveAttribute('data-available', '0');
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await guest.locator('article').getByText(DEMO.item).first().click();
      const again = guest.getByTestId('sheet-group').filter({ hasText: groupName });
      await expect(again.getByTestId('sheet-option')).toHaveCount(2);
      await expect(again).not.toContainText('سلطة');
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from addon_groups where merchant_id = $1 and name_ar = $2', [merchantId, groupName]);
        // the test's order is closed, so the table takes new orders next time
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('offers and discounts', () => {
  test('a percentage off a section shows on the menu, is charged on the order and shows on the receipt', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const item = await withDb(async (db) =>
      (await db.query<{ id: string; price: number; section_id: string; section: string }>(
        `select i.id, i.price::float as price, i.section_id, s.name_ar as section
           from menu_items i join menu_sections s on s.id = i.section_id where i.merchant_id = $1 and i.name_ar = $2 limit 1`,
        [merchantId, DEMO.item]
      )).rows[0]!
    );
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, taxRate: 0, serviceRate: 0 };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const offerName = `خصم اختبار ${Date.now().toString(36)}`;

    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/offers?new=items');
      const form = page.getByTestId('offer-new');
      await form.locator('input[name=name]').fill(offerName);
      await form.locator('select[name=kind]').selectOption('percent');
      await form.locator('input[name=value]').fill('20');
      await form.locator('input[name=scope][value=sections]').check();
      // "sections" with nothing ticked is refused
      await Promise.all([page.waitForURL(/error=targets/), form.getByRole('button', { name: 'اعمل العرض' }).click()]);
      await expect(page.getByTestId('offer-error')).toBeVisible();
      const again = page.getByTestId('offer-new');
      await again.locator('input[name=name]').fill(offerName);
      await again.locator('input[name=value]').fill('20');
      await again.locator('input[name=scope][value=sections]').check();
      await again.locator(`input[name=section_ids][value="${item.section_id}"]`).check();
      await Promise.all([page.waitForURL(/saved=1/), again.getByRole('button', { name: 'اعمل العرض' }).click()]);
      const card = page.getByTestId('offer-card').filter({ hasText: offerName });
      await expect(card).toHaveAttribute('data-state', 'live');
      await expect(card).toContainText('-20%');

      // the guest sees the offers strip and the struck price
      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      const strip = guest.getByTestId('offers-strip');
      await expect(strip).toContainText(offerName);
      // a tap on the card shows only the offer's items, the item among them
      await strip.getByTestId('offer-card').filter({ hasText: offerName }).getByRole('button').click();
      await expect(guest.getByTestId('clear-offer-filter')).toBeVisible();
      await expect(guest.locator('article').getByText(DEMO.item).first()).toBeVisible();
      const expected = Math.round(item.price * 0.8 * 100) / 100;
      await guest.locator('article').getByText(DEMO.item).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف العرض');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await expect(guest.getByTestId('track-discount').first()).toContainText(offerName);

      const line = await withDb(async (db) =>
        (await db.query<{ id: string; order_id: string; unit_price: number; original_price: number; discount: number; offer_name: string; extras: number }>(
          `select i.id, i.order_id, i.unit_price::float as unit_price, i.original_price::float as original_price, i.discount::float as discount, i.offer_name,
                  coalesce((select sum(price_delta) from order_item_options where order_item_id = i.id), 0)::float as extras
             from order_items i join orders o on o.id = i.order_id
            where o.merchant_id = $1 and i.item_id = $2 order by o.created_at desc, i.seq desc limit 1`,
          [merchantId, item.id]
        )).rows[0]!
      );
      expect(line.offer_name).toBe(offerName);
      expect(line.discount).toBeCloseTo(Math.round(item.price * 0.2 * 100) / 100, 2);
      // the offer takes off the item's price only; add-ons keep their price
      expect(line.unit_price).toBeCloseTo(expected + line.extras, 2);
      expect(line.original_price).toBeCloseTo(item.price + line.extras, 2);

      // the cashier and the receipt show it
      await page.goto('/orders');
      await expect(page.getByTestId('order-discount').first()).toContainText(offerName);
      await page.goto(`/receipt/${line.order_id}`);
      await expect(page.getByTestId('receipt-discount')).toContainText(offerName);

      // stopped: the menu goes back to the normal price
      await page.goto('/menu/offers');
      await Promise.all([page.waitForURL(/saved=1/), page.getByTestId('offer-card').filter({ hasText: offerName }).getByTestId('offer-toggle').click()]);
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await expect(guest.getByTestId('offer-card').filter({ hasText: offerName })).toHaveCount(0);
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from offers where merchant_id = $1 and name_ar = $2', [merchantId, offerName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('meals', () => {
  test('a meal of fixed items and a drink choice shows what it saves, and the kitchen sees what is in it', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const ids = await withDb(async (db) =>
      Object.fromEntries(
        (await db.query<{ id: string; name_ar: string }>(
          `select id, name_ar from menu_items where merchant_id = $1 and name_ar in ('كلوب ساندوتش', 'بطاطس بالجبنة', 'ليمون بالنعناع', 'موهيتو')`,
          [merchantId]
        )).rows.map((row) => [row.name_ar, row.id])
      )
    );
    const sectionId = await withDb(async (db) => (await db.query<{ section_id: string }>('select section_id from menu_items where id = $1', [ids['كلوب ساندوتش']])).rows[0]!.section_id);
    const savedSettings = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(savedSettings || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, taxRate: 0, serviceRate: 0 };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const mealName = `وجبة اختبار ${Date.now().toString(36)}`;

    // every save reloads the page on a new address; wait for that one, not one already showing
    const saved = async (click: Promise<void>) => {
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), click]);
    };
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/meals');
      const form = page.getByTestId('meal-new');
      if ((await form.getAttribute('open')) === null) await form.locator('summary').click();
      await form.locator('input[name=name]').fill(mealName);
      await form.locator('input[name=price]').fill('60');
      await form.locator('select[name=section_id]').selectOption(sectionId);
      await form.locator(`input[name=item_ids][value="${ids['كلوب ساندوتش']}"]`).check();
      await form.locator(`input[name=item_ids][value="${ids['بطاطس بالجبنة']}"]`).check();
      await saved(form.getByRole('button', { name: 'اعمل الوجبة' }).click());
      const card = page.getByTestId('meal-card').filter({ hasText: mealName });
      await expect(card.getByTestId('meal-fixed')).toHaveCount(2);

      // a required drink choice: lemon mint at no extra, mojito +5
      await card.locator('input[name=name][placeholder*="اختار مشروب"]').fill('اختار مشروب');
      await saved(card.getByRole('button', { name: 'ضيف اختيار' }).click());
      const choice = () => page.getByTestId('meal-card').filter({ hasText: mealName }).getByTestId('meal-choice');
      await choice().locator('select[name=item_id]').selectOption(ids['ليمون بالنعناع']);
      await saved(choice().getByRole('button', { name: 'ضيف' }).click());
      await choice().locator('select[name=item_id]').selectOption(ids['موهيتو']);
      await choice().locator('input[name=price]').fill('5');
      await saved(choice().getByRole('button', { name: 'ضيف' }).click());
      await expect(choice().getByTestId('meal-choice-option')).toHaveCount(2);
      await expect(choice().getByTestId('meal-choice-option').nth(1)).toContainText('موهيتو');
      // 32 + 22 + the cheapest drink (14) = 68 against 60
      await expect(page.getByTestId('meal-card').filter({ hasText: mealName })).toContainText('8');

      // the guest: the meals row, the contents and the saving, then a mojito meal
      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await expect(guest.getByTestId('meals-row')).toContainText(mealName);
      await expect(guest.getByTestId('meals-row')).toContainText('كلوب ساندوتش');
      await guest.getByTestId('meals-row').getByText(mealName).click();
      const drinks = guest.getByTestId('sheet-group').filter({ hasText: 'اختار مشروب' });
      await drinks.getByTestId('sheet-option').filter({ hasText: 'موهيتو' }).click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف الوجبة');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await guest.close();

      const line = await withDb(async (db) =>
        (await db.query<{ unit_price: number; components: string; discount: number }>(
          `select i.unit_price::float as unit_price, i.components, i.discount::float as discount from order_items i join orders o on o.id = i.order_id
            where o.merchant_id = $1 and i.name_ar = $2 order by o.created_at desc limit 1`,
          [merchantId, mealName]
        )).rows[0]!
      );
      expect(line.unit_price).toBe(65);
      expect(line.discount).toBe(0);
      expect(line.components).toBe('كلوب ساندوتش ×1 · بطاطس بالجبنة ×1');
      await page.goto('/orders');
      await expect(page.getByTestId('order-components').first()).toContainText('كلوب ساندوتش');
    } finally {
      await withDb(async (db) => {
        await db.query(`delete from menu_items where merchant_id = $1 and name_ar = $2`, [merchantId, mealName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [savedSettings, merchantId]);
      });
    }
  });
});

test.describe('easier menu building', () => {
  test('add-ons are ticked on the item itself, and a new meal shows its price separately and the saving', async ({ page }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const groupName = `صوصات ${Date.now().toString(36)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/addons');
      const fresh = page.getByTestId('addon-new');
      if ((await fresh.getAttribute('open')) === null) await fresh.locator('summary').click();
      await fillGroup(fresh, groupName, [['كاتشب'], ['مايونيز', '3']]);
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before), fresh.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      // a group that shows nowhere yet says so, with its link panel open
      await expect(page.getByTestId('addon-group').filter({ hasText: groupName }).getByTestId('addon-links')).toBeVisible();

      // tick it on the item's own screen
      await page.goto('/menu/items');
      await page.getByText('كلوب ساندوتش').first().click();
      // picked from a closed list, then shown as a chip
      const addons = page.getByTestId('item-addons');
      await addons.getByTestId('add-addon-group').selectOption({ label: groupName });
      await expect(addons.getByTestId('item-addon-chip').filter({ hasText: groupName })).toBeVisible();
      await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const linked = await withDb(async (db) =>
        (await db.query(
          `select 1 from addon_links l join addon_groups g on g.id = l.group_id join menu_items i on i.id = l.item_id
            where g.merchant_id = $1 and g.name_ar = $2 and i.name_ar = 'كلوب ساندوتش'`,
          [merchantId, groupName]
        )).rowCount
      );
      expect(linked).toBe(1);
      await page.goto('/menu/addons');
      await expect(page.getByTestId('addon-group').filter({ hasText: groupName }).getByTestId('addon-where')).toContainText('كلوب ساندوتش');

      // the meal calculator: 32 + 22 = 54, a price of 45 saves 9 (17%)
      await page.goto('/menu/meals');
      const form = page.getByTestId('meal-new');
      if ((await form.getAttribute('open')) === null) await form.locator('summary').click();
      await form.getByLabel('كلوب ساندوتش').check();
      await form.getByLabel('بطاطس بالجبنة').check();
      await expect(form.getByTestId('meal-math')).toContainText('54');
      await form.locator('input[name=price]').fill('45');
      await expect(form.getByTestId('meal-saving')).toContainText('9');
      await expect(form.getByTestId('meal-saving')).toContainText('17%');
      await form.locator('input[name=price]').fill('60');
      await expect(form.getByTestId('meal-saving')).toContainText('أغلى');
    } finally {
      await withDb((db) => db.query('delete from addon_groups where merchant_id = $1 and name_ar = $2', [merchantId, groupName]));
    }
  });
});

test.describe('order offers', () => {
  test('free delivery over an amount and a discount: the cart nudges, the order is charged and the receipt says so', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, deliveryEnabled: true, deliveryFee: 15, deliveryMin: 0, taxRate: 0, serviceRate: 0 };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    // many orders in one test run would hit the guest-order limit (6 a minute from one address)
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const tag = Date.now().toString(36);
    const freeName = `توصيل ${tag}`;
    const discountName = `خصم طلب ${tag}`;

    try {
      await signIn(page, DEMO.owner, DEMO.password);
      // free delivery over 50
      await page.goto('/menu/offers');
      await page.getByTestId('offer-type-free_delivery').click();
      const free = page.getByTestId('order-offer-form-free_delivery');
      await free.locator('input[name=name]').fill(freeName);
      await free.locator('input[name=min_subtotal]').fill('50');
      let before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), free.getByRole('button', { name: 'اعمل العرض' }).click()]);
      await expect(page.getByTestId('order-offer-card').filter({ hasText: freeName })).toHaveAttribute('data-state', 'live');
      // 10% off table orders over 30 (not delivery)
      await page.goto('/menu/offers?new=order_discount');
      const discount = page.getByTestId('order-offer-form-order_discount');
      await discount.locator('input[name=name]').fill(discountName);
      await discount.locator('input[name=min_subtotal]').fill('30');
      await discount.locator('input[name=value]').fill('10');
      await discount.locator('input[name=modes][value=delivery]').uncheck();
      before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), discount.getByRole('button', { name: 'اعمل العرض' }).click()]);

      // the guest at a table: a latte alone is below 30, so the cart says how much is left
      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await expect(guest.getByTestId('offers-strip')).toContainText('للطلب فوق');
      const add = async (name: string) => {
        await guest.locator('article').getByText(name, { exact: true }).first().click();
        await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      };
      await add('لاتيه');
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.locator('[data-testid=order-offer-next]:visible')).toContainText('خصم 10%');
      await guest.keyboard.press('Escape');
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      // the club sandwich takes it over 30: the discount is applied in the cart
      await add('كلوب ساندوتش');
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.locator('[data-testid=order-offer-applied]:visible')).toContainText(discountName);
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await expect(guest.getByTestId('cart-order-discount')).toBeVisible();
      // as a delivery order the same cart (over 50) gets free delivery instead
      await guest.getByRole('button', { name: 'دليفري' }).click();
      await expect(guest.getByTestId('cart-delivery')).toContainText('مجانًا');
      // and the table discount is not for delivery orders
      await expect(guest.getByTestId('cart-order-discount')).toHaveCount(0);
      await guest.getByRole('button', { name: 'على الترابيزة' }).click();
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف العرض');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await expect(guest.getByTestId('track-order-discount')).toContainText(discountName);

      const order = await withDb(async (db) =>
        (await db.query<{ id: string; total: number; order_discount: number; order_offer_name: string; items: number }>(
          `select o.id, o.total::float as total, o.order_discount::float as order_discount, o.order_offer_name,
                  (select coalesce(sum(unit_price * qty), 0) from order_items where order_id = o.id)::float as items
             from orders o where o.merchant_id = $1 order by o.created_at desc limit 1`,
          [merchantId]
        )).rows[0]!
      );
      expect(order.order_offer_name).toBe(discountName);
      expect(order.order_discount).toBeCloseTo(Math.round(order.items * 10) / 100, 2);
      expect(order.total).toBeCloseTo(order.items - order.order_discount, 2);
      await page.goto(`/receipt/${order.id}`);
      await expect(page.getByTestId('receipt-order-discount')).toContainText(discountName);
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where merchant_id = $1 and name_ar in ($2, $3)', [merchantId, freeName, discountName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('quantity offers', () => {
  test('buy 2 hot drinks and the cheapest third is free: tag, nudge, applied and charged', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const hot = await withDb(async (db) => (await db.query<{ id: string }>(`select id from menu_sections where merchant_id = $1 and name_ar = 'مشروبات ساخنة'`, [merchantId])).rows[0]!.id);
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, taxRate: 0, serviceRate: 0 };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const offerName = `٢ والتالت ${Date.now().toString(36)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/offers');
      await page.getByTestId('offer-type-buy_x_get_y').click();
      const form = page.getByTestId('order-offer-form-buy_x_get_y');
      await form.locator('input[name=name]').fill(offerName);
      await form.locator('input[name=match][value=any]').check();
      await form.locator(`input[name=section_ids][value="${hot}"]`).check();
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), form.getByRole('button', { name: 'اعمل العرض' }).click()]);
      await expect(page.getByTestId('order-offer-card').filter({ hasText: offerName })).toContainText('مشروبات ساخنة');

      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await expect(guest.getByTestId('quantity-tag').first()).toContainText('اشتري 2 وخد 1');
      const add = async (name: string) => {
        await guest.locator('article').getByText(name, { exact: true }).first().click();
        await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      };
      await add('قهوة تركي');
      await add('كابتشينو');
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.locator('[data-testid=order-offer-units]:visible')).toContainText('ضيف 1 كمان');
      await guest.keyboard.press('Escape');
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await add('شاي بالنعناع');
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.locator('[data-testid=order-offer-applied]:visible')).toContainText(offerName);
      // the cart step already shows the discount and what is left to pay
      await expect(guest.locator('[data-testid=cart-step-discount]:visible')).toContainText('9');
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      // the cheapest of the three (mint tea, 9) is free
      await expect(guest.getByTestId('cart-order-discount')).toContainText('9');
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف الكمية');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await guest.close();
      const order = await withDb(async (db) =>
        (await db.query<{ total: number; order_discount: number; order_offer_name: string }>(
          `select total::float as total, order_discount::float as order_discount, order_offer_name from orders where merchant_id = $1 order by created_at desc limit 1`,
          [merchantId]
        )).rows[0]!
      );
      expect(order.order_offer_name).toBe(offerName);
      expect(order.order_discount).toBe(9);
      expect(order.total).toBe(12 + 17);
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where merchant_id = $1 and name_ar = $2', [merchantId, offerName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('offers on the table bill', () => {
  test('two orders at a table reach the discount together, and paying splits it over them', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const offerName = `خصم الفاتورة ${Date.now().toString(36)}`;
    await withDb(async (db) => {
      await db.query(`delete from rate_limits where key like 'order:%'`);
      await db.query(`update orders set status = 'served', paid_at = coalesce(paid_at, now()::text) where merchant_id = $1 and table_label = '7' and paid_at is null`, [merchantId]);
    });
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      // the shop counts offers on the table bill
      await page.goto('/orders/settings');
      await page.getByTestId('offers-on').locator('input[value=bill]').check();
      await page.locator('input[name=taxRate]').fill('0');
      await page.locator('input[name=serviceRate]').fill('0');
      await Promise.all([page.waitForURL(/\/orders\/settings\?saved=1/), page.locator('[data-testid=orders-settings] button[type=submit]').click()]);
      await page.goto('/menu/offers?new=order_discount');
      const form = page.getByTestId('order-offer-form-order_discount');
      await form.locator('input[name=name]').fill(offerName);
      await form.locator('input[name=min_subtotal]').fill('40');
      await form.locator('input[name=value]').fill('10');
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), form.getByRole('button', { name: 'اعمل العرض' }).click()]);

      const order = async (item: string) => {
        const guest = await browser.newPage();
        await guest.goto(await tablePath(DEMO.menuSlug, '7'));
        await guest.getByText(item, { exact: true }).first().click();
        await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
        await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
        // no nudge on a table order: the cart says the offer counts on the bill
        await expect(guest.locator('[data-testid=offers-on-bill-note]:visible')).toBeVisible();
        await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
        const name = guest.locator('input[name=customer_name]');
        if (await name.isVisible().catch(() => false)) await name.fill('ضيف الفاتورة');
        await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
        await guest.close();
        // the kitchen starts it, so the next one is a new order
        await withDb((db) => db.query(`update orders set status = 'preparing' where merchant_id = $1 and table_label = '7' and status = 'new'`, [merchantId]));
      };
      await order('لاتيه');
      await order('كلوب ساندوتش');
      const sent = await withDb(async (db) =>
        (await db.query<{ id: string; total: number; order_discount: number }>(
          `select id, total::float as total, order_discount::float as order_discount from orders where merchant_id = $1 and table_label = '7' and paid_at is null order by created_at`,
          [merchantId]
        )).rows
      );
      expect(sent.length).toBe(2);
      expect(sent.every((row) => row.order_discount === 0)).toBe(true);
      const items = sent.reduce((sum, row) => sum + row.total, 0);

      // the bill: 10% of both orders together
      await page.goto('/orders/tables');
      const bill = page.locator('[data-table="7"]');
      await expect(bill.getByTestId('bill-offer')).toContainText(offerName);
      const discount = Math.round(items * 10) / 100;
      await expect(bill.getByTestId('bill-total')).toContainText(String(Math.round((items - discount) * 100) / 100));
      await bill.getByTestId('pay-cash').click();
      await expect(page.locator('[data-table="7"]')).toHaveCount(0);

      const paid = await withDb(async (db) =>
        (await db.query<{ total: number; order_discount: number; order_offer_name: string | null }>(
          `select total::float as total, order_discount::float as order_discount, order_offer_name from orders where id = any($1)`,
          [sent.map((row) => row.id)]
        )).rows
      );
      expect(Math.round(paid.reduce((sum, row) => sum + row.order_discount, 0) * 100) / 100).toBe(discount);
      expect(Math.round(paid.reduce((sum, row) => sum + row.total, 0) * 100) / 100).toBe(Math.round((items - discount) * 100) / 100);
      expect(paid.every((row) => row.order_offer_name === offerName)).toBe(true);
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where merchant_id = $1 and name_ar = $2', [merchantId, offerName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

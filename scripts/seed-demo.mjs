#!/usr/bin/env node
/**
 * Optional demo data: npm run db:seed
 * One merchant, two branches, three logins, two programs (stamps and points),
 * six customers with cards and a few transactions, so no screen is empty.
 * Password for all demo logins: Demo@2026
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { connect } from './lib-db.mjs';

const root = process.cwd();

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$16384$${salt}$${hash}`;
}

const id = () => randomUUID();
const code = () => randomBytes(24).toString('hex');
const cardNumber = () => `LY-${randomBytes(3).toString('hex').toUpperCase()}`;
const now = () => new Date().toISOString();


/** A tiny stand-in for the old sql.js calls: run(sql, params) and exec(sql) → [{ columns, values }]. */
async function openDb() {
  const client = await connect();
  const toPg = (sql) => { let n = 0; return sql.replace(/\?/g, () => `$${++n}`); };
  const norm = (params) => (params ?? []).map((v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v));
  return {
    run: (sql, params) => client.query(toPg(sql), norm(params)),
    exec: async (sql, params) => {
      const result = await client.query({ text: toPg(sql), values: norm(params), rowMode: 'array' });
      if (!result.fields || result.rows.length === 0) return [];
      return [{ columns: result.fields.map((f) => f.name), values: result.rows }];
    },
    close: () => client.end(),
  };
}

async function main() {
  // Demo accounts with a published password are for development only.
  const isProduction = process.env.NODE_ENV === 'production';
  const explicitlyAllowed = process.argv.includes('--demo') || process.env.DEMO_DATA === '1';
  if (isProduction && !explicitlyAllowed) {
    console.error('Demo data is development only. Nothing was written.');
    console.error('If you really mean it on this machine: npm run db:seed -- --demo');
    process.exit(1);
  }

  const db = await openDb();

  const existing = (await db.exec("select id from merchants where slug = 'al-waha-demo'"));
  if (existing.length > 0 && existing[0].values.length > 0) {
    console.log('Demo data already exists. Nothing to do.');
    await db.close();
    return;
  }

  const merchantCurrency = 'SAR';
  const merchantId = id();
  const branchA = id();
  const branchB = id();
  const stampsProgram = id();
  const pointsProgram = id();
  const time = now();

  await db.run(
    `insert into merchants (id, name, slug, country, currency, email, onboarding_completed, created_at, updated_at)
     values (?, 'مقهى الواحة', 'al-waha-demo', 'SA', ?, 'owner@demo.local', 1, ?, ?)`,
    [merchantId, merchantCurrency, time, time]
  );

  await db.run(
    `insert into branches (id, merchant_id, name, code, menu_slug, city, address, phone, is_active, created_at, updated_at)
     values (?, ?, 'فرع الملز', 'RUH-01', 'al-waha-malaz', 'الرياض', 'شارع الملز العام', '0112223333', 1, ?, ?)`,
    [branchA, merchantId, time, time]
  );
  await db.run(
    `insert into branches (id, merchant_id, name, code, menu_slug, city, address, phone, is_active, created_at, updated_at)
     values (?, ?, 'فرع الروضة', 'RUH-02', 'al-waha-rawda', 'الرياض', 'طريق الأمير سلطان', '0112224444', 1, ?, ?)`,
    [branchB, merchantId, time, time]
  );

  // Program 1: stamps ------------------------------------------------------
  await db.run(
    `insert into programs (id, merchant_id, name, slug, description, type, currency_per_point, points_per_currency, stamps_required,
                           reward_title, reward_cost_points, logo_url, background_color, text_color, terms,
                           min_minutes_between_stamps, max_invoice_amount, invoice_required, welcome_points,
                           join_enabled, is_active, created_at, updated_at)
     values (?, ?, 'أختام الواحة', 'al-waha-stamps', 'اجمع أختام واحصل على قهوة', 'stamps', 1, 1, 8,
             'قهوة مجانية', 0, null, '#0f172a', '#ffffff', 'ختم واحد لكل فاتورة، والحد الأدنى للفاتورة 15 ريال.',
             30, 500, 0, 0, 1, 1, ?, ?)`,
    [stampsProgram, merchantId, time, time]
  );

  // Program 2: points ------------------------------------------------------
  await db.run(
    `insert into programs (id, merchant_id, name, slug, description, type, currency_per_point, points_per_currency, stamps_required,
                           reward_title, reward_cost_points, logo_url, background_color, text_color, terms,
                           min_minutes_between_stamps, max_invoice_amount, invoice_required, welcome_points,
                           join_enabled, is_active, created_at, updated_at)
     values (?, ?, 'نقاط الواحة', 'al-waha-points', 'كل ريال = نقطة', 'points', 1, 1, null,
             'مشروب مجاني', 100, null, '#134e4a', '#ffffff', 'النقاط تنتهي بعد سنة من آخر زيارة.',
             0, null, 0, 20, 1, 1, ?, ?)`,
    [pointsProgram, merchantId, time, time]
  );

  // an Arabic-named program, so the Arabic join link and QR are exercised by the demo data too
  const coffeeProgram = id();
  await db.run(
    `insert into programs (id, merchant_id, name, slug, description, type, currency_per_point, points_per_currency, stamps_required,
                           reward_title, reward_cost_points, logo_url, background_color, text_color, terms,
                           min_minutes_between_stamps, max_invoice_amount, invoice_required, welcome_points,
                           join_enabled, is_active, created_at, updated_at)
     values (?, ?, 'كارت القهوة', 'كارت-القهوة-66086a', 'كل 6 أكواب = كوب مجاني', 'stamps', 1, 1, 6,
             'كوب مجاني', 0, null, '#7c2d12', '#ffffff', 'ختم واحد لكل فاتورة.',
             0, null, 0, 0, 1, 1, ?, ?)`,
    [coffeeProgram, merchantId, time, time]
  );

  for (const [title, cost, order] of [
    ['خصم 10%', 50, 0],
    ['مشروب مجاني', 100, 1],
    ['قطعة حلوى', 150, 2],
  ]) {
    await db.run(
      `insert into program_rewards (id, merchant_id, program_id, title, cost_points, sort_order, is_active, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id(), merchantId, pointsProgram, title, cost, order, time, time]
    );
  }

  // Plans change between releases, so take the first one the database has
  // instead of hardcoding a code that may no longer exist.
  // The plans table is (id, name, price, currency, ...) — the plan key IS the id.
  const planRows = (await db.exec('select id, name, price, currency from plans where is_active = 1 order by sort_order asc, id asc'));
  const firstPlan = planRows[0]?.values?.[0] ?? [];
  const planId = firstPlan[0] ?? null;
  const planCode = firstPlan[0] ?? 'orders';
  // the demo shop is priced in its own currency, like any real merchant
  const shopCurrency = merchantCurrency;
  const priceRow = planId
    ? (await db.exec(`select price from plan_prices where plan_id = '${planId}' and currency = '${shopCurrency}'`))
    : [];
  const planPrice = Number(priceRow[0]?.values?.[0]?.[0] ?? 0) || 0;
  const planCurrency = shopCurrency;
  if (!planId) {
    console.error('No active plan found in the plans table. Run: npm run db:migrate');
    process.exit(1);
  }
  await db.run(
    `insert into subscriptions (id, merchant_id, plan_id, plan, status, price_per_month, currency, trial_ends_at,
                                current_period_start, current_period_end, provider, created_at, updated_at)
     values (?, ?, ?, ?, 'trialing', ?, ?, ?, ?, ?, 'trial', ?, ?)`,
    [id(), merchantId, planId, planCode, planPrice, planCurrency, new Date(Date.now() + 14 * 864e5).toISOString(), time, new Date(Date.now() + 14 * 864e5).toISOString(), time, time]
  );

  // tables for the first branch so the table picker and the table QR codes work
  for (const [index, label] of ['1', '2', '3', '4', '5', '6', '7', '8'].entries()) {
    await db.run(
      'insert into branch_tables (id, merchant_id, branch_id, label, sort_order, is_active, created_at) values (?, ?, ?, ?, ?, 1, ?)',
      [id(), merchantId, branchA, label, index + 1, time]
    );
  }

  const past = new Date(Date.now() - 3 * 864e5).toISOString();
  const password = hashPassword('Demo@2026');
  const people = [
    // demo accounts are ordinary accounts: platform admin comes from config, never from the seed
    { email: 'owner@demo.local', name: 'أحمد الشافعي', role: 'owner', branch: null, admin: 1 },
    { email: 'manager@demo.local', name: 'خالد العتيبي', role: 'manager', branch: null, admin: 0 },
    { email: 'cashier@demo.local', name: 'نورة القحطاني', role: 'cashier', branch: branchA, admin: 0 },
  ];

  for (const person of people) {
    const userId = id();
    await db.run('insert into users (id, email, password_hash, full_name, created_at) values (?, ?, ?, ?, ?)', [
      userId,
      person.email,
      password,
      person.name,
      time,
    ]);
    await db.run(
      `insert into staff (id, merchant_id, user_id, email, full_name, role, branch_id, status,
                          is_platform_admin, invite_token, accepted_at, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
      [id(), merchantId, userId, person.email, person.name, person.role, person.branch, person.admin, id(), time, time, time]
    );
  }

  const customers = [
    ['سارة المطيري', '0551000001', 5, 145],
    ['فهد الدوسري', '0551000002', 2, 60],
    ['ريم السبيعي', '0551000003', 8, 220],
    ['عبدالله الحربي', '0551000004', 0, 0],
    ['منى الشهري', '0551000005', 3, 95],
    ['ماجد الزهراني', '0551000006', 7, 310],
  ];

  for (const [name, phone, stamps, points] of customers) {
    const customerId = id();
    const cardId = id();
    await db.run(
      `insert into customers (id, merchant_id, full_name, phone, total_visits, total_spent, marketing_opt_in,
                              auth_provider, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 1, 'local', ?, ?)`,
      [customerId, merchantId, name, phone, Math.max(1, Math.round(points / 40)), points, time, time]
    );
    await db.run(
      `insert into cards (id, merchant_id, customer_id, program_id, card_number, card_code, welcome_granted,
                          points, stamps, balance, status, issued_at, last_visit_at, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, 'active', ?, ?, ?, ?)`,
      [cardId, merchantId, customerId, stampsProgram, cardNumber(), code(), stamps, points, time, time, time, time]
    );

    if (stamps > 0) {
      // dated in the past, so the "30 minutes between stamps" rule does not
      // block the first stamp a cashier tries in the demo
      await db.run(
        `insert into transactions (id, merchant_id, card_id, branch_id, type, amount, points, stamps, note,
                                   created_at, points_after, stamps_after)
         values (?, ?, ?, ?, 'earn', 0, 0, ?, 'زيارة', ?, 0, ?)`,
        [id(), merchantId, cardId, branchA, stamps, past, stamps]
      );
      await db.run('update cards set last_visit_at = ? where id = ?', [past, cardId]);
    }
  }

  // one customer also has a points card, to show both program types
  const pointsCustomer = (await db.exec("select id from customers where phone = '0551000001'"))[0].values[0][0];
  await db.run(
    `insert into cards (id, merchant_id, customer_id, program_id, card_number, card_code, welcome_granted,
                        points, stamps, balance, status, issued_at, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, 1, 120, 0, 120, 'active', ?, ?, ?)`,
    [id(), merchantId, pointsCustomer, pointsProgram, cardNumber(), code(), time, time, time]
  );
  {
    const pointsCard = (await db.exec("select id from cards where customer_id = ? and program_id = ?", [
      pointsCustomer,
      pointsProgram,
    ]))[0].values[0][0];
    await db.run(
      `insert into transactions (id, merchant_id, card_id, branch_id, type, amount, points, stamps, note,
                                 invoice_number, created_at, points_after, stamps_after)
       values (?, ?, ?, ?, 'earn', 120, 120, 0, 'زيارة', 'INV-DEMO-1', ?, 120, 0)`,
      [id(), merchantId, pointsCard, branchA, past]
    );
  }

  // Digital menu: four Arabic sections, one item marked sold out -------------
  const menuSections = [
    {
      name_ar: 'مشروبات ساخنة',
      name_en: 'Hot drinks',
      icon: 'coffee',
      items: [
        ['قهوة تركي', 'Turkish coffee', 12, 'محضّرة على الرمل', 'featured', 8, 60],
        ['لاتيه', 'Latte', 18, '', null, 6, 190],
        ['كابتشينو', 'Cappuccino', 17, '', null, 6, 150],
        ['شاي بالنعناع', 'Mint tea', 9, '', null, 5, 40],
        ['إسبريسو دوبل', 'Double espresso', 14, '', 'new', 4, 10],
      ],
    },
    {
      name_ar: 'مشروبات باردة',
      name_en: 'Cold drinks',
      icon: 'cold',
      items: [
        ['آيس لاتيه', 'Iced latte', 20, '', 'featured', 5, 210],
        ['عصير برتقال طازج', 'Fresh orange juice', 16, 'معصور في المحل', null, 4, 120],
        ['ليمون بالنعناع', 'Lemon and mint', 14, '', null, 4, 90],
        ['موهيتو', 'Mojito', 19, '', 'new', 5, 140],
      ],
    },
    {
      name_ar: 'ساندوتشات وسناكس',
      name_en: 'Sandwiches and snacks',
      icon: 'sandwich',
      items: [
        ['كلوب ساندوتش', 'Club sandwich', 32, 'مع بطاطس', 'featured', 15, 620],
        ['حلومي مشوي', 'Grilled halloumi', 26, '', null, 12, 480],
        ['بطاطس بالجبنة', 'Cheese fries', 22, '', null, 10, 540],
        ['كرواسون جبنة', 'Cheese croissant', 15, '', null, 5, 320],
      ],
    },
    {
      name_ar: 'حلويات',
      name_en: 'Desserts',
      icon: 'dessert',
      items: [
        ['تشيز كيك', 'Cheesecake', 24, '', 'featured', 3, 380],
        ['براوني', 'Brownie', 22, '', null, 3, 420],
        ['أم علي', 'Om Ali', 20, '', null, 8, 350],
      ],
    },
  ];

  let sectionOrder = 0;
  for (const section of menuSections) {
    sectionOrder += 1;
    const sectionId = id();
    await db.run(
      `insert into menu_sections (id, merchant_id, name_ar, name_en, icon, sort_order, is_active, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [sectionId, merchantId, section.name_ar, section.name_en, section.icon, sectionOrder, time, time]
    );

    let itemOrder = 0;
    for (const [nameAr, nameEn, price, description, badge, prep, calories] of section.items) {
      itemOrder += 1;
      // one item is marked sold out on purpose, so the menu shows the hiding rule
      const available = nameAr === 'كرواسون جبنة' ? 0 : 1;
      await db.run(
        `insert into menu_items (id, merchant_id, section_id, name_ar, name_en, description_ar, description_en, price,
                                 image_url, badge, prep_minutes, calories, is_available, sort_order, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, null, ?, null, ?, ?, ?, ?, ?, ?, ?)`,
        [id(), merchantId, sectionId, nameAr, nameEn, description || null, price, badge, prep, calories, available, itemOrder, time, time]
      );
    }
  }

  // paid options on the latte so the item sheet is not empty on a fresh install
  const latte = (await db.exec("select id from menu_items where merchant_id = '" + merchantId + "' and name_ar = 'لاتيه' limit 1"));
  const latteId = latte[0]?.values?.[0]?.[0];
  if (latteId) {
    const sizeGroup = id();
    const extrasGroup = id();
    await db.run('insert into menu_item_option_groups (id, merchant_id, item_id, name_ar, name_en, kind, is_required, sort_order) values (?, ?, ?, ?, ?, ?, ?, ?)', [sizeGroup, merchantId, latteId, 'الحجم', 'Size', 'single', 1, 1]);
    await db.run('insert into menu_item_options (id, merchant_id, group_id, name_ar, name_en, price_delta, is_default, sort_order) values (?, ?, ?, ?, ?, ?, ?, ?)', [id(), merchantId, sizeGroup, 'صغير', 'Small', 0, 1, 1]);
    await db.run('insert into menu_item_options (id, merchant_id, group_id, name_ar, name_en, price_delta, is_default, sort_order) values (?, ?, ?, ?, ?, ?, ?, ?)', [id(), merchantId, sizeGroup, 'كبير', 'Large', 3, 0, 2]);
    await db.run('insert into menu_item_option_groups (id, merchant_id, item_id, name_ar, name_en, kind, is_required, sort_order) values (?, ?, ?, ?, ?, ?, ?, ?)', [extrasGroup, merchantId, latteId, 'إضافات', 'Extras', 'multi', 0, 2]);
    await db.run('insert into menu_item_options (id, merchant_id, group_id, name_ar, name_en, price_delta, is_default, sort_order) values (?, ?, ?, ?, ?, ?, ?, ?)', [id(), merchantId, extrasGroup, 'حليب لوز', 'Almond milk', 2, 0, 1]);
    await db.run('insert into menu_item_options (id, merchant_id, group_id, name_ar, name_en, price_delta, is_default, sort_order) values (?, ?, ?, ?, ?, ?, ?, ?)', [id(), merchantId, extrasGroup, 'شوت إسبريسو', 'Extra shot', 4, 0, 2]);
  }

  await db.close();

  console.log('Demo data ready.');
  console.log('  owner@demo.local    / Demo@2026  (owner)');
  console.log('  platform admin: owner@demo.local (already admin, opens /admin/plans)');
  console.log('  manager@demo.local  / Demo@2026  (manager)');
  console.log('  cashier@demo.local  / Demo@2026  (cashier, branch 1)');
  console.log('  join pages: /join/al-waha-stamps, /join/al-waha-points and an Arabic one: /join/' + encodeURIComponent('كارت-القهوة-66086a'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

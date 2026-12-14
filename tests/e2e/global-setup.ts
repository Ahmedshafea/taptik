import { hashPassword, newId, OTHER, TABLE_LINK_SECRET, withDb } from './db';

/**
 * Puts the demo shop on the full plan and adds a second shop next to it, with its
 * own owner, branch, menu item and customer, so the tests can check that neither
 * shop ever sees the other's data. Safe to run again: the second shop is added once.
 */
export default async function globalSetup() {
  await withDb(async (db) => {
    // a known table-link secret, so the tests can sign table QR addresses themselves
    await db.query(
      `insert into platform_settings (key, label, value, is_secret, updated_at) values ('table_link_secret', 'e2e', $1, 1, $2)
       on conflict (key) do update set value = excluded.value`,
      [TABLE_LINK_SECRET, new Date().toISOString()]
    );
    // both shops on the full plan, so every screen the tests open is unlocked
    const ends = new Date(Date.now() + 30 * 86_400_000).toISOString();
    await db.query(
      `update subscriptions set plan_id = 'loyalty', plan = 'loyalty', status = 'active', current_period_end = $1
        where merchant_id = (select id from merchants where slug = 'al-waha-demo')`,
      [ends]
    );

    const exists = await db.query('select 1 from merchants where slug = $1', [OTHER.slug]);
    if (exists.rowCount) return;

    const now = new Date().toISOString();
    const merchantId = newId();
    const userId = newId();
    const sectionId = newId();

    await db.query('begin');
    try {
      await db.query(
        `insert into merchants (id, name, slug, country, currency, email, onboarding_completed, created_at, updated_at)
         values ($1, 'محل الاختبار التاني', $2, 'EG', 'EGP', $3, 1, $4, $4)`,
        [merchantId, OTHER.slug, OTHER.owner, now]
      );
      await db.query('insert into users (id, email, password_hash, full_name, created_at) values ($1, $2, $3, $4, $5)', [
        userId,
        OTHER.owner,
        hashPassword(OTHER.password),
        'صاحب المحل التاني',
        now,
      ]);
      await db.query(
        `insert into staff (id, merchant_id, user_id, email, full_name, role, status, is_platform_admin,
                            invite_token, accepted_at, created_at, updated_at)
         values ($1, $2, $3, $4, 'صاحب المحل التاني', 'owner', 'active', 0, $5, $6, $6, $6)`,
        [newId(), merchantId, userId, OTHER.owner, newId(), now]
      );
      await db.query(
        `insert into branches (id, merchant_id, name, menu_slug, is_active, created_at, updated_at)
         values ($1, $2, 'الفرع الرئيسي', $3, 1, $4, $4)`,
        [newId(), merchantId, OTHER.menuSlug, now]
      );
      await db.query(
        `insert into menu_sections (id, merchant_id, name_ar, sort_order, is_active, created_at, updated_at)
         values ($1, $2, 'مشروبات', 1, 1, $3, $3)`,
        [sectionId, merchantId, now]
      );
      await db.query(
        `insert into menu_items (id, merchant_id, section_id, name_ar, price, is_available, sort_order, created_at, updated_at)
         values ($1, $2, $3, $4, 25, 1, 1, $5, $5)`,
        [newId(), merchantId, sectionId, OTHER.item, now]
      );
      await db.query(
        `insert into customers (id, merchant_id, full_name, phone, created_at, updated_at)
         values ($1, $2, $3, '01099990000', $4, $4)`,
        [newId(), merchantId, OTHER.customer, now]
      );
      await db.query(
        `insert into subscriptions (id, merchant_id, plan_id, plan, status, current_period_end, created_at, updated_at)
         values ($1, $2, 'loyalty', 'loyalty', 'active', $3, $4, $4)`,
        [newId(), merchantId, ends, now]
      );
      await db.query('commit');
    } catch (error) {
      await db.query('rollback');
      throw error;
    }
  });
}

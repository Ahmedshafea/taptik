import { all, one } from './db';
import { deliverMail } from './email';
import { getAppBaseUrl, getPlatformSetting } from './repo';
import { countryLabel } from './countries';

/**
 * Emails the platform admin about a shop that just signed up: who, where,
 * which plan, and whether it is on a trial or waiting for activation.
 * Sent to the address in the admin settings, else to every platform admin.
 * Best effort: a failed email never blocks the signup.
 */
export async function notifyNewSignup(merchantId: string): Promise<void> {
  try {
    const row = await one<{
      name: string;
      country: string | null;
      currency: string;
      phone: string | null;
      owner_name: string | null;
      owner_email: string;
      plan_name: string | null;
      status: string;
      trial_ends_at: string | null;
    }>(
      `select m.name, m.country, m.currency, m.phone, s.full_name as owner_name, s.email as owner_email,
              p.name as plan_name, sub.status, sub.trial_ends_at
         from merchants m
         join staff s on s.merchant_id = m.id and s.role = 'owner'
         left join subscriptions sub on sub.merchant_id = m.id
         left join plans p on p.id = sub.plan_id
        where m.id = ?
        order by s.created_at asc
        limit 1`,
      [merchantId]
    );
    if (!row) return;

    const recipients = await platformRecipients();
    if (recipients.length === 0) return;

    const base = (await getAppBaseUrl()).replace(/\/$/, '');
    const state = row.status === 'trialing' && row.trial_ends_at
      ? `تجربة مجانية لحد ${row.trial_ends_at.slice(0, 10)}`
      : 'مستني التفعيل';
    const text = [
      `مطعم جديد سجّل على المنصة: ${row.name}`,
      '',
      `صاحب المطعم: ${row.owner_name ?? '—'}`,
      `الإيميل: ${row.owner_email}`,
      `التليفون: ${row.phone ?? '—'}`,
      `الدولة: ${row.country ? countryLabel(row.country, 'ar') : '—'} (${row.currency})`,
      `الباقة اللي اختارها: ${row.plan_name ?? '—'}`,
      `الحالة: ${state}`,
      '',
      `فعّل الاشتراك من صفحة المطاعم: ${base}/admin/merchants`,
    ].join('\n');

    await Promise.all(
      recipients.map((to) => deliverMail({ to, subject: `اشتراك جديد: ${row.name}`, text }).catch((error) =>
          console.warn('[signup-notice] email failed', (error as Error).message)
        ))
    );
  } catch (error) {
    console.warn('[signup notice] not sent', (error as Error).message);
  }
}

/**
 * Who hears about shops at the platform: the address in the admin settings, else
 * every platform admin. `fullOnly` skips the setting and reaches the full admins
 * themselves (escalations are theirs to decide).
 */
export async function platformRecipients(fullOnly = false): Promise<string[]> {
  if (!fullOnly) {
    const configured = ((await getPlatformSetting('signup_notify_email')) ?? '').trim();
    if (configured) return configured.split(/[,\s]+/).filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
  }
  const admins = await all<{ email: string }>(
    `select distinct u.email from staff s join users u on u.id = s.user_id
      where s.is_platform_admin = 1 and s.status = 'active'${fullOnly ? " and s.admin_role = 'full'" : ''}`
  );
  return admins.map((admin) => admin.email);
}

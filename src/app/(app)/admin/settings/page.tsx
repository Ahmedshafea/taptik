import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { maskSecret } from '@/lib/format';
import { getUserTotp, listPlatformAdmins, listPlatformSettings, getPlatformSetting } from '@/lib/repo';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { WalletPanel } from '../wallet-panel';
import { AddSettingForm, SettingRow } from '../setting-row';
import { mailProvider } from '@/lib/email';
import { saveContactAction, saveMailAction, savePaymentDetailsAction, saveSubscriptionRulesAction, testMailAction } from '../actions';
import { BILLING_KEYS, getBillingConfig } from '@/lib/platform-config';
import { DEFAULT_PRODUCT, getProduct } from '@/lib/product';
import { getContact } from '@/lib/contact';
import { BrandForm } from '../brand/brand-form';
import { SecurityPanel } from './security-panel';
import { qrSvg } from '@/lib/qr-svg';
import { otpauthUrl } from '@/lib/totp';

export const dynamic = 'force-dynamic';

const TABS = ['subscription', 'payment', 'email', 'identity', 'security', 'advanced'] as const;
type Tab = (typeof TABS)[number];

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; mail?: string; rules?: string; pay?: string; sec?: string; contact?: string }>;
}) {
  const { user, staff } = await requirePlatformAdmin();
  const full = staff.admin_role === 'full';
  const sp = await searchParams;
  // support admins only reach their own security settings here
  const tab: Tab = !full ? 'security' : (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as Tab) : 'subscription';
  const mailStatus = sp.mail ?? '';
  const t = await getTranslations('admin');

  const ownCards: string[] = ['smtp_user', 'smtp_pass', 'support_whatsapp', 'signup_notify_email', 'landing_content', ...Object.values(BILLING_KEYS)];
  const settings = (await listPlatformSettings()).filter((setting) => !ownCards.includes(setting.key));
  const rules = await getBillingConfig();
  const provider = await mailProvider();
  const smtpUser = (await getPlatformSetting('smtp_user')) ?? '';
  const supportWhatsapp = (await getPlatformSetting('support_whatsapp')) ?? '';
  const notifyEmail = (await getPlatformSetting('signup_notify_email')) ?? '';
  const mailMessage = mailStatus.startsWith('test_failed')
    ? t('mailTestFailed')
    : ['saved', 'test_ok', 'bad_address', 'no_pass'].includes(mailStatus)
      ? t(`mail_${mailStatus}` as never)
      : null;

  const totp = tab === 'security' ? await getUserTotp(user.id) : null;
  const scanning = Boolean(totp && !totp.enabled && totp.secret);
  const admins = tab === 'security' && full ? await listPlatformAdmins() : [];
  const product = tab === 'identity' ? await getProduct() : null;
  const contact = tab === 'identity' ? await getContact() : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('settingsTitle')}</h1>
        <p className="page-subtitle">{t('settingsSubtitle')}</p>
      </div>

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" data-testid="settings-tabs">
        {(full ? TABS : (['security'] as const)).map((key) => (
          <Link
            key={key}
            href={`/admin/settings?tab=${key}`}
            data-tab={key}
            className={`whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm ${tab === key ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'bg-card hover:bg-muted'}`}
          >
            {t(`settingsTab.${key}`)}
          </Link>
        ))}
      </nav>

      {tab === 'subscription' ? (
        <>
          <Card id="rules">
            <CardHeader>
              <CardTitle className="text-base">{t('rulesTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {sp.rules === 'saved' ? <p className="text-emerald-700">{t('rulesSaved')}</p> : null}
              {sp.rules === 'bad_email' ? <p className="error-text">{t('signupBadEmail')}</p> : null}
              {sp.rules === 'bad_days' ? <p className="error-text">{t('rulesBadDays')}</p> : null}
              <p className="hint-text">{t('rulesHelp')}</p>
              <form action={saveSubscriptionRulesAction} className="grid gap-3 sm:grid-cols-2" data-testid="rules-form">
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('graceDays')}</span>
                  <input name="grace_days" type="number" min={0} max={60} dir="ltr" defaultValue={rules.graceDays} className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('afterGrace')}</span>
                  <select name="after_grace" defaultValue={rules.afterGrace} className="h-9 rounded-md border bg-background px-3 text-sm">
                    <option value="closed">{t('afterGraceClosed')}</option>
                    <option value="menu">{t('afterGraceMenu')}</option>
                  </select>
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('reminderDays')}</span>
                  <input name="reminder_days" dir="ltr" defaultValue={rules.reminderDays.join(', ')} placeholder="7, 3, 1" className="h-9 rounded-md border bg-background px-3 text-sm" />
                  <span className="hint-text">{t('reminderDaysHelp')}</span>
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('notifyEmail')}</span>
                  <input name="signup_notify_email" dir="ltr" defaultValue={notifyEmail} placeholder={t('notifyEmailPlaceholder')} className="h-9 rounded-md border bg-background px-3 text-sm" />
                  <span className="hint-text">{t('notifyHelp')}</span>
                </label>
                <div className="sm:col-span-2">
                  <button type="submit" className="h-9 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">{t('save')}</button>
                </div>
              </form>
            </CardContent>
          </Card>
        </>
      ) : null}

      {tab === 'payment' ? (
        <>
          <Card id="pay">
            <CardHeader>
              <CardTitle className="text-base">{t('payTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="hint-text">{t('payHelp')}</p>
              {sp.pay === 'saved' ? <p className="text-emerald-700">{t('paySaved')}</p> : null}
              {sp.pay === 'bad_whatsapp' ? <p className="error-text">{t('whatsappBad')}</p> : null}
              <form action={savePaymentDetailsAction} className="grid gap-3 sm:grid-cols-3" data-testid="pay-form">
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('whatsappTitle')}</span>
                  <input name="support_whatsapp" dir="ltr" defaultValue={supportWhatsapp} placeholder="201001234567" inputMode="tel" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('payInstapay')}</span>
                  <input name="pay_instapay" dir="ltr" defaultValue={rules.payInstapay} placeholder="name@instapay" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('payVodafone')}</span>
                  <input name="pay_vodafone" dir="ltr" defaultValue={rules.payVodafone} placeholder="01001234567" inputMode="tel" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col sm:col-span-3">
                  <span className="text-xs font-medium">{t('payBank')}</span>
                  <textarea name="pay_bank" rows={2} defaultValue={rules.payBank} placeholder={t('payBankPlaceholder')} className="rounded-md border bg-background px-3 py-2 text-sm" />
                </label>
                <div className="sm:col-span-3">
                  <button type="submit" className="h-9 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">{t('save')}</button>
                </div>
              </form>
            </CardContent>
          </Card>
        </>
      ) : null}

      {tab === 'email' ? (
        <>
          <Card id="mail">
            <CardHeader>
              <CardTitle className="text-base">{t('mailTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p data-testid="mail-provider" className={provider ? 'text-emerald-700' : 'text-amber-700'}>
                {provider?.kind === 'smtp'
                  ? t('mailViaSmtp', { address: provider.user })
                  : provider?.kind === 'resend'
                    ? t('mailViaResend', { address: provider.from })
                    : t('mailOff')}
              </p>
              {mailMessage ? <p className={mailStatus === 'saved' || mailStatus === 'test_ok' ? 'text-emerald-700' : 'error-text'}>{mailMessage}</p> : null}
              <p className="hint-text">{t('mailHelp')}</p>
              <form action={saveMailAction} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('mailAddress')}</span>
                  <input name="smtp_user" type="email" dir="ltr" defaultValue={smtpUser} required placeholder="name@gmail.com" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('mailPassword')}</span>
                  <input name="smtp_pass" type="password" dir="ltr" autoComplete="new-password" placeholder={smtpUser ? t('mailKeep') : 'xxxx xxxx xxxx xxxx'} className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground">{t('mailSave')}</button>
              </form>
              <div className="flex flex-wrap gap-2">
                {provider ? (
                  <form action={testMailAction}>
                    <button type="submit" className="h-8 rounded-md border px-3 text-xs font-medium hover:bg-muted">{t('mailTest')}</button>
                  </form>
                ) : null}
                {smtpUser ? (
                  <form action={saveMailAction}>
                    <input type="hidden" name="remove" value="1" />
                    <button type="submit" className="h-8 rounded-md border px-3 text-xs font-medium text-destructive hover:bg-destructive/10">{t('mailRemove')}</button>
                  </form>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}

      {tab === 'identity' && product ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('brand')}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="hint-text pb-3">{t('brandSubtitle')}</p>
              <BrandForm product={product} defaults={DEFAULT_PRODUCT} />
            </CardContent>
          </Card>

          {contact ? (
            <Card id="contact">
              <CardHeader>
                <CardTitle className="text-base">{t('contactTitle')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="hint-text">{t('contactHelp')}</p>
                {sp.contact === 'saved' ? <p className="text-emerald-700">{t('contactSaved')}</p> : null}
                {sp.contact === 'bad_phone' ? <p className="error-text">{t('contactBadPhone')}</p> : null}
                {sp.contact === 'bad_email' ? <p className="error-text">{t('contactBadEmail')}</p> : null}
                <form action={saveContactAction} className="grid gap-3 sm:grid-cols-3" data-testid="contact-form">
                  <label className="field flex flex-col sm:col-span-3">
                    <span className="text-xs font-medium">{t('contactAddress')}</span>
                    <input name="contact_address" defaultValue={contact.address} className="h-9 rounded-md border bg-background px-3 text-sm" />
                  </label>
                  <label className="field flex flex-col">
                    <span className="text-xs font-medium">{t('contactPhone')}</span>
                    <input name="contact_phone" dir="ltr" inputMode="tel" defaultValue={contact.phone} placeholder="01228160348" className="h-9 rounded-md border bg-background px-3 text-sm" />
                  </label>
                  <label className="field flex flex-col sm:col-span-2">
                    <span className="text-xs font-medium">{t('contactEmail')}</span>
                    <input name="contact_email" dir="ltr" type="email" defaultValue={contact.email} className="h-9 rounded-md border bg-background px-3 text-sm" />
                  </label>
                  <div className="sm:col-span-3">
                    <button type="submit" className="h-9 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">{t('save')}</button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}

      {tab === 'security' && totp ? (
        <SecurityPanel
          message={sp.sec ?? null}
          totpEnabled={totp.enabled}
          scanning={scanning}
          qr={scanning && totp.secret ? qrSvg(otpauthUrl(totp.secret, user.email, 'TapTik')) : null}
          secret={scanning ? totp.secret : null}
          full={full}
          me={staff.id}
          admins={admins}
        />
      ) : null}

      {tab === 'advanced' ? (
        <>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">{t('advancedNote')}</div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('keys')}</CardTitle>
            </CardHeader>
            <CardContent>
              {settings.length === 0 ? (
                <p className="pb-2 text-sm text-muted-foreground">{t('noSettings')}</p>
              ) : (
                settings.map((setting) => (
                  <SettingRow
                    key={setting.key}
                    settingKey={setting.key}
                    label={setting.label ?? setting.key}
                    shownValue={Number(setting.is_secret) === 1 ? maskSecret(setting.value) : setting.value}
                    isSecret={Number(setting.is_secret) === 1}
                  />
                ))
              )}
              <p className="hint-text py-2">{t('maskedNote')}</p>
            </CardContent>
          </Card>
          <WalletPanel />
          <AddSettingForm />
          <p className="text-sm">
            <Link href="/admin/links" className="text-primary hover:underline">{t('adminLinks')}</Link>
          </p>
        </>
      ) : null}
    </div>
  );
}

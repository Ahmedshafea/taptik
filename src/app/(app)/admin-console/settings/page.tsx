import { cookies } from 'next/headers';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { maskSecret } from '@/lib/format';
import { getUserTotp, listPlatformAdmins, listPlatformSettings, getPlatformSetting } from '@/lib/repo';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { WalletPanel } from '../wallet-panel';
import { AddSettingForm, SettingRow } from '../setting-row';
import { mailProvider } from '@/lib/email';
import { saveContactAction, saveGoogleAction, saveMailAction, savePaymentDetailsAction, savePaymobAction, paymobSwitchAction, saveSubscriptionRulesAction, testMailAction } from '../actions';
import { getPaymobConfig } from '@/lib/billing/paymob';
import { publicBase } from '@/lib/billing/service';
import { CopyButton } from '@/components/copy-button';
import { ReadySubmit } from '@/components/ready-submit';
import { canEncryptSettings, settingsEncryptionRequired } from '@/lib/secret-box';
import { BILLING_KEYS, getBillingConfig } from '@/lib/platform-config';
import { DEFAULT_PRODUCT, getProduct } from '@/lib/product';
import { getContact } from '@/lib/contact';
import { BrandForm } from '../brand/brand-form';
import { SecurityPanel } from './security-panel';
import { qrSvg } from '@/lib/qr-svg';
import { otpauthUrl } from '@/lib/totp';
import { googleRedirectUri } from '@/lib/google-auth';

export const dynamic = 'force-dynamic';

const TABS = ['subscription', 'payment', 'email', 'identity', 'security', 'advanced'] as const;
type Tab = (typeof TABS)[number];

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; mail?: string; google?: string; rules?: string; pay?: string; sec?: string; contact?: string; paymob?: string }>;
}) {
  const { user, staff } = await requirePlatformAdmin();
  const full = staff.admin_role === 'full';
  const sp = await searchParams;
  // support admins only reach their own security settings here
  const tab: Tab = !full ? 'security' : (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as Tab) : 'subscription';
  const mailStatus = sp.mail ?? '';
  const mailWhy = mailStatus.startsWith('test_failed') ? ((await cookies()).get('mail_why')?.value ?? '') : '';
  const t = await getTranslations('admin');

  const PAYMOB_CARD_KEYS = ['paymob_api_key', 'paymob_secret_key', 'paymob_public_key', 'paymob_hmac_secret', 'paymob_integration_id', 'paymob_wallet_integration_id'];
  const ownCards: string[] = ['google_client_id', 'google_client_secret', 'smtp_user', 'smtp_pass', 'smtp_host', 'smtp_port', 'smtp_from', 'smtp_reply_to', 'support_whatsapp', 'signup_notify_email', 'landing_content', ...Object.values(BILLING_KEYS), ...PAYMOB_CARD_KEYS];
  const settings = (await listPlatformSettings()).filter((setting) => !ownCards.includes(setting.key));
  const rules = await getBillingConfig();
  const provider = await mailProvider();
  const smtpUser = (await getPlatformSetting('smtp_user')) ?? '';
  const smtpHost = (await getPlatformSetting('smtp_host')) ?? '';
  const smtpPort = (await getPlatformSetting('smtp_port')) ?? '';
  const smtpFrom = (await getPlatformSetting('smtp_from')) ?? '';
  const smtpReplyTo = (await getPlatformSetting('smtp_reply_to')) ?? '';
  const supportWhatsapp = (await getPlatformSetting('support_whatsapp')) ?? '';
  const notifyEmail = (await getPlatformSetting('signup_notify_email')) ?? '';
  const mailMessage = mailStatus.startsWith('test_failed')
    ? t('mailTestFailed')
    : ['saved', 'test_ok', 'bad_address', 'no_pass', 'bad_server'].includes(mailStatus)
      ? t(`mail_${mailStatus}` as never)
      : null;

  const totp = tab === 'security' ? await getUserTotp(user.id) : null;
  const googleId = tab === 'security' ? ((await getPlatformSetting('google_client_id')) ?? '') : '';
  const googleHasSecret = tab === 'security' ? Boolean(await getPlatformSetting('google_client_secret')) : false;
  const googleMessage = ['saved', 'removed', 'bad'].includes(String(sp.google ?? ''))
    ? t(`google_${sp.google}` as never)
    : null;
  const scanning = Boolean(totp && !totp.enabled && totp.secret);
  const admins = tab === 'security' && full ? await listPlatformAdmins() : [];
  const product = tab === 'identity' ? await getProduct() : null;
  const contact = tab === 'identity' ? await getContact() : null;
  const paymob = tab === 'payment' ? await getPaymobConfig() : null;
  const appBase = tab === 'payment' ? await publicBase() : '';
  const paymobMissing = paymob
    ? [
        !paymob.apiKey ? t('paymobSecretKey') : null,
        !paymob.publicKey && !paymob.iframeId ? t('paymobPublicKey') : null,
        !paymob.hmacSecret ? t('paymobHmac') : null,
        !paymob.cardIntegration && !paymob.walletIntegration ? t('paymobCardIntegration') : null,
      ].filter((item): item is string => Boolean(item))
    : [];
  const paymobTestKeys = Boolean(paymob?.apiKey?.includes('_test_'));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('settingsTitle')}</h1>
        <p className="page-subtitle">{t('settingsSubtitle')}</p>
      </div>
      {settingsEncryptionRequired() && !canEncryptSettings() ? (
        <p role="alert" className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm text-destructive" data-testid="no-encryption-key">
          {t('noEncryptionKey')}
        </p>
      ) : null}

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" data-testid="settings-tabs">
        {(full ? TABS : (['security'] as const)).map((key) => (
          <Link
            key={key}
            href={`/admin-console/settings?tab=${key}`}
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
                  <span className="text-xs font-medium">{t('afterReminderDays')}</span>
                  <input name="after_reminder_days" dir="ltr" defaultValue={rules.afterReminderDays.join(', ')} placeholder="1, 4, 7" className="h-9 rounded-md border bg-background px-3 text-sm" data-testid="after-reminder-days" />
                  <span className="hint-text">{t('afterReminderDaysHelp')}</span>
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
          <Card id="paymob" data-testid="paymob-card">
            <CardHeader>
              <CardTitle className="text-base">{t('paymobTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {paymob?.mode === 'live' ? (
                <p className="rounded-md bg-emerald-50 p-2 text-emerald-800" data-testid="paymob-status" data-live="1">
                  {t(paymobTestKeys ? 'paymobLiveTest' : 'paymobLive')}
                </p>
              ) : paymob?.keysReady ? (
                <p className="rounded-md bg-sky-50 p-2 text-sky-900" data-testid="paymob-status" data-live="0" data-ready="1">
                  {t('paymobReadyOff')}
                </p>
              ) : (
                <p className="rounded-md bg-amber-50 p-2 text-amber-900" data-testid="paymob-status" data-live="0">
                  {t('paymobOff', { missing: paymobMissing.join('، ') })}
                </p>
              )}
              {paymob?.keysReady ? (
                <form action={paymobSwitchAction} data-testid="paymob-switch">
                  <input type="hidden" name="on" value={paymob.enabled ? '0' : '1'} />
                  <button type="submit" className={`h-9 rounded-md px-3 text-sm font-semibold ${paymob.enabled ? 'border hover:bg-muted' : 'bg-primary text-primary-foreground'}`}>
                    {paymob.enabled ? t('paymobSwitchOff') : t('paymobSwitchOn')}
                  </button>
                </form>
              ) : null}
              {sp.paymob === 'saved' || sp.paymob === 'switched_on' || sp.paymob === 'switched_off' ? <p className="text-emerald-700">{t(sp.paymob === 'saved' ? 'paySaved' : `paymob_${sp.paymob}`)}</p> : null}
              {sp.paymob && !['saved', 'switched_on', 'switched_off'].includes(sp.paymob) ? <p className="error-text" role="alert">{t(`paymob_${sp.paymob}` as never)}</p> : null}
              <p className="hint-text">{t('paymobHelp')}</p>
              <form action={savePaymobAction} className="grid gap-3 sm:grid-cols-2" data-testid="paymob-form">
                <label className="field">
                  <span className="text-xs font-medium">{t('paymobSecretKey')}</span>
                  <input
                    name="paymob_secret_key"
                    type="password"
                    dir="ltr"
                    autoComplete="off"
                    placeholder={paymob?.apiKey ? t('paymobKeepSecret') : 'egy_sk_live_…'}
                    className="input"
                  />
                </label>
                <label className="field">
                  <span className="text-xs font-medium">{t('paymobPublicKey')}</span>
                  <input name="paymob_public_key" dir="ltr" autoComplete="off" defaultValue={paymob?.publicKey ?? ''} placeholder="egy_pk_live_…" className="input" />
                </label>
                <label className="field">
                  <span className="text-xs font-medium">{t('paymobHmac')}</span>
                  <input
                    name="paymob_hmac_secret"
                    type="password"
                    dir="ltr"
                    autoComplete="off"
                    placeholder={paymob?.hmacSecret ? t('paymobKeepSecret') : ''}
                    className="input"
                  />
                  <span className="hint-text">{t('paymobHmacHint')}</span>
                </label>
                <label className="field">
                  <span className="text-xs font-medium">{t('paymobCardIntegration')}</span>
                  <input name="paymob_integration_id" dir="ltr" inputMode="numeric" defaultValue={paymob?.cardIntegration ?? ''} className="input" />
                </label>
                <label className="field">
                  <span className="text-xs font-medium">{t('paymobWalletIntegration')}</span>
                  <input name="paymob_wallet_integration_id" dir="ltr" inputMode="numeric" defaultValue={paymob?.walletIntegration ?? ''} className="input" />
                  <span className="hint-text">{t('paymobWalletHint')}</span>
                </label>
                <div className="sm:col-span-2">
                  <ReadySubmit className="h-9 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60" data-testid="paymob-save">
                    {t('save')}
                  </ReadySubmit>
                </div>
              </form>
              <div className="space-y-2 rounded-md border p-3">
                <p className="text-xs font-medium">{t('paymobCallbacks')}</p>
                <div className="grid gap-1">
                  <span className="text-xs text-muted-foreground">{t('paymobProcessed')}</span>
                  <span className="flex items-center gap-2"><code dir="ltr" className="flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{`${appBase}/api/paymob/webhook`}</code><CopyButton value={`${appBase}/api/paymob/webhook`} /></span>
                </div>
                <div className="grid gap-1">
                  <span className="text-xs text-muted-foreground">{t('paymobResponse')}</span>
                  <span className="flex items-center gap-2"><code dir="ltr" className="flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{`${appBase}/billing`}</code><CopyButton value={`${appBase}/billing`} /></span>
                </div>
              </div>
            </CardContent>
          </Card>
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
                  <span className="text-xs font-medium">PayPal</span>
                  <input name="pay_paypal" dir="ltr" defaultValue={rules.payPaypal} placeholder="paypal.me/… / name@example.com" className="h-9 rounded-md border bg-background px-3 text-sm" />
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
                {provider ? t('mailViaSmtp', { address: provider.from, host: provider.host }) : t('mailOff')}
              </p>
              {mailMessage ? <p className={mailStatus === 'saved' || mailStatus === 'test_ok' ? 'text-emerald-700' : 'error-text'}>{mailMessage}</p> : null}
              {mailStatus.startsWith('test_failed') && mailWhy ? (
                <p dir="ltr" className="rounded-md bg-muted px-3 py-2 text-start font-mono text-xs" data-testid="mail-why">
                  {mailWhy.slice(0, 240)}
                </p>
              ) : null}
              <p className="hint-text">{t('mailHelp')}</p>
              <form action={saveMailAction} className="grid gap-2 sm:grid-cols-2" data-testid="mail-form">
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('mailServer')}</span>
                  <input name="smtp_host" type="text" dir="ltr" defaultValue={smtpHost} placeholder="smtp.gmail.com  /  smtp-relay.brevo.com" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('mailPort')}</span>
                  <input name="smtp_port" type="number" dir="ltr" defaultValue={smtpPort} placeholder="465  /  587" inputMode="numeric" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('mailLogin')}</span>
                  <input name="smtp_user" type="text" dir="ltr" defaultValue={smtpUser} placeholder="name@gmail.com  /  …@smtp-brevo.com" required autoComplete="off" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('mailPassword')}</span>
                  <input name="smtp_pass" type="password" dir="ltr" autoComplete="new-password" placeholder={smtpUser ? t('mailKeep') : ''} className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('mailFrom')}</span>
                  <input name="smtp_from" type="email" dir="ltr" defaultValue={smtpFrom} placeholder="noreply@taptikapp.com" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <label className="field flex flex-col">
                  <span className="text-xs font-medium">{t('mailReplyTo')}</span>
                  <input name="smtp_reply_to" type="email" dir="ltr" defaultValue={smtpReplyTo} placeholder="support@…" className="h-9 rounded-md border bg-background px-3 text-sm" />
                </label>
                <div className="sm:col-span-2">
                  <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground">{t('mailSave')}</button>
                </div>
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
                  <label className="field flex flex-col">
                    <span className="text-xs font-medium">{t('contactWhatsapp')}</span>
                    <input name="contact_whatsapp" dir="ltr" inputMode="tel" defaultValue={contact.whatsapp} placeholder="01284887431" className="h-9 rounded-md border bg-background px-3 text-sm" />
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

      {tab === 'security' && full ? (
        <Card id="google" data-testid="google-card">
          <CardHeader>
            <CardTitle className="text-base">{t('googleTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p data-testid="google-status" className={googleId && googleHasSecret ? 'text-emerald-700' : 'text-amber-700'}>
              {googleId && googleHasSecret ? t('googleOn') : t('googleOff')}
            </p>
            {googleMessage ? <p className={sp.google === 'bad' ? 'error-text' : 'text-emerald-700'}>{googleMessage}</p> : null}
            <p className="hint-text">{t('googleHelp')}</p>
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-3 py-2">
              <span className="text-xs font-medium">{t('googleRedirect')}</span>
              <code dir="ltr" className="break-all text-xs" data-testid="google-redirect">{googleRedirectUri()}</code>
              <CopyButton value={googleRedirectUri()} />
            </div>
            <form action={saveGoogleAction} className="grid gap-2 sm:grid-cols-2">
              <label className="field flex flex-col">
                <span className="text-xs font-medium">Client ID</span>
                <input name="google_client_id" dir="ltr" defaultValue={googleId} required placeholder="….apps.googleusercontent.com" className="h-9 rounded-md border bg-background px-3 text-sm" />
              </label>
              <label className="field flex flex-col">
                <span className="text-xs font-medium">Client secret</span>
                <input name="google_client_secret" type="password" dir="ltr" autoComplete="new-password" placeholder={googleHasSecret ? t('mailKeep') : 'GOCSPX-…'} className="h-9 rounded-md border bg-background px-3 text-sm" />
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground">{t('mailSave')}</button>
              </div>
            </form>
            {googleId ? (
              <form action={saveGoogleAction}>
                <input type="hidden" name="remove" value="1" />
                <button type="submit" className="h-8 rounded-md border px-3 text-xs font-medium text-destructive hover:bg-destructive/10">{t('googleRemove')}</button>
              </form>
            ) : null}
          </CardContent>
        </Card>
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
            <Link href="/admin-console/links" className="text-primary hover:underline">{t('adminLinks')}</Link>
          </p>
        </>
      ) : null}
    </div>
  );
}

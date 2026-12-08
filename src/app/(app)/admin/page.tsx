import { getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { maskSecret } from '@/lib/format';
import { listPlatformSettings } from '@/lib/repo';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { WalletPanel } from './wallet-panel';
import { AddSettingForm, SettingRow } from './setting-row';
import { mailProvider } from '@/lib/email';
import { getPlatformSetting } from '@/lib/repo';
import { saveMailAction, savePaymentDetailsAction, saveSubscriptionRulesAction, testMailAction } from './actions';
import { BILLING_KEYS, getBillingConfig } from '@/lib/platform-config';

export const dynamic = 'force-dynamic';

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ mail?: string; rules?: string; pay?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const mailStatus = sp.mail ?? '';
  const t = await getTranslations('admin');

  // the mail keys have their own card below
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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
        {t('envNote')}
      </div>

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
              <span className="text-xs font-medium">{t('trialScope')}</span>
              <select name="trial_scope" defaultValue={rules.trialScope} className="h-9 rounded-md border bg-background px-3 text-sm">
                <option value="plan">{t('trialScopePlan')}</option>
                <option value="all">{t('trialScopeAll')}</option>
              </select>
            </label>
            <label className="field flex flex-col">
              <span className="text-xs font-medium">{t('trialLimits')}</span>
              <select name="trial_limits" defaultValue={rules.trialLimits} className="h-9 rounded-md border bg-background px-3 text-sm">
                <option value="plan">{t('trialLimitsPlan')}</option>
                <option value="none">{t('trialLimitsNone')}</option>
              </select>
            </label>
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

      <WalletPanel />

      <AddSettingForm />
    </div>
  );
}

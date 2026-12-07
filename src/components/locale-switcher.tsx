import { getLocale, getTranslations } from 'next-intl/server';
import { setLocale } from '@/app/locale-action';
import { Languages } from 'lucide-react';

export default async function LocaleSwitcher() {
  const locale = await getLocale();
  const t = await getTranslations('common');
  const next = locale === 'ar' ? 'en' : 'ar';

  return (
    <form action={setLocale}>
      <input type="hidden" name="locale" value={next} />
      <button
        type="submit"
        className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
      >
        <Languages className="h-3.5 w-3.5" />
        {t('language')}
      </button>
    </form>
  );
}

import { getTranslations } from 'next-intl/server';

/** Shown inside the dashboard frame while a page's data loads, so a slow read never looks like a blank screen. */
export default async function Loading() {
  const t = await getTranslations('common');
  return (
    <div className="grid min-h-[50vh] place-items-center" role="status" aria-live="polite" data-testid="page-loading">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary motion-reduce:animate-none" />
        {t('loading')}
      </div>
    </div>
  );
}

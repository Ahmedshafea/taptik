import { getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { listPlatformLinks } from '@/lib/repo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { deleteLink, toggleLink } from '../actions';
import { AddLinkForm } from './add-link-form';

export const dynamic = 'force-dynamic';

export default async function AdminLinksPage() {
  await requirePlatformAdmin('full');
  const t = await getTranslations('admin');
  const tCommon = await getTranslations('common');

  const links = await listPlatformLinks();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('links')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('links')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {links.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('noLinks')}</p>
          ) : (
            links.map((link) => (
              <div
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{link.label}</p>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    dir="ltr"
                    className="block truncate text-xs text-primary hover:underline"
                  >
                    {link.url}
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{t(`kinds.${link.kind}` as never)}</Badge>
                  <Badge variant={link.is_active ? 'success' : 'secondary'}>
                    {link.is_active ? tCommon('active') : tCommon('inactive')}
                  </Badge>
                  <form action={toggleLink}>
                    <input type="hidden" name="id" value={link.id} />
                    <input type="hidden" name="is_active" value={String(!link.is_active)} />
                    <Button variant="outline" size="sm" type="submit">
                      {link.is_active ? tCommon('inactive') : tCommon('active')}
                    </Button>
                  </form>
                  <form action={deleteLink}>
                    <input type="hidden" name="id" value={link.id} />
                    <Button variant="ghost" size="sm" type="submit">
                      {tCommon('delete')}
                    </Button>
                  </form>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <AddLinkForm />
    </div>
  );
}

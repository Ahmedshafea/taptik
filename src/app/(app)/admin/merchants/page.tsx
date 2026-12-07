import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDate, formatNumber } from '@/lib/format';
import { listMerchantsOverview } from '@/lib/repo';
import { Card, CardContent } from '@/components/ui/card';
import { LinkMaker } from '@/components/link-maker';
import { ownerResetLinkAction } from '../actions';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

export default async function AdminMerchantsPage() {
  await requirePlatformAdmin();
  const t = await getTranslations('admin');
  const locale = await getLocale();

  const merchants = await listMerchantsOverview();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('merchants')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <Card>
        <CardContent className="px-0 pt-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('merchantName')}</TableHead>
                <TableHead>{t('staffCount')}</TableHead>
                <TableHead>{t('customersCount')}</TableHead>
                <TableHead>{t('cardsCount')}</TableHead>
                <TableHead>{t('createdAt')}</TableHead>
                <TableHead>{t('ownerAccess')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {merchants.map((merchant) => (
                <TableRow key={merchant.id}>
                  <TableCell className="font-medium">
                    {merchant.name}
                    <span dir="ltr" className="ms-2 text-xs text-muted-foreground">
                      {merchant.currency}
                    </span>
                  </TableCell>
                  <TableCell className="num">{formatNumber(merchant.staff_count)}</TableCell>
                  <TableCell className="num">{formatNumber(merchant.customer_count)}</TableCell>
                  <TableCell className="num">{formatNumber(merchant.card_count)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatDate(merchant.created_at, locale)}
                  </TableCell>
                  <TableCell>
                    <LinkMaker
                      action={ownerResetLinkAction}
                      id={merchant.id}
                      label={t('ownerResetLink')}
                      note={t('ownerResetNote')}
                      copyLabel={t('copyLink')}
                      copiedLabel={t('copied')}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

import { getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { listBranches } from '@/lib/repo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/empty-state';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AddBranchDialog } from './add-branch-dialog';
import { EditBranchDialog } from './edit-branch-dialog';
import { deleteBranchAction, toggleBranch } from './actions';
import { ConfirmSubmit } from '@/components/confirm-submit';

export const dynamic = 'force-dynamic';

export default async function BranchesPage() {
  const { staff } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('branches');
  const tCommon = await getTranslations('common');

  const branches = await listBranches(staff.merchant_id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <AddBranchDialog />
      </div>

      <Card>
        <CardContent className="px-0 pt-2">
          {branches.length === 0 ? (
            <EmptyState text={t('empty')} hint={t('emptyHint')} action={<AddBranchDialog />} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('name')}</TableHead>
                  <TableHead>{t('city')}</TableHead>
                  <TableHead>{t('phone')}</TableHead>
                  <TableHead>{t('menu')}</TableHead>
                  <TableHead>{tCommon('status')}</TableHead>
                  <TableHead className="text-end">{tCommon('actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {branches.map((branch) => (
                  <TableRow key={branch.id}>
                    <TableCell className="font-medium">
                      {branch.name}
                      {branch.code ? (
                        <span dir="ltr" className="ms-2 text-xs text-muted-foreground">
                          {branch.code}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>{branch.city ?? tCommon('none')}</TableCell>
                    <TableCell dir="ltr" className="num text-xs">
                      {branch.phone ?? tCommon('none')}
                    </TableCell>
                    <TableCell>
                      {branch.menu_slug ? (
                        <a
                          href={`/m/${encodeURIComponent(branch.menu_slug)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          {t('menuLink')}
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">{tCommon('none')}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={branch.is_active ? 'success' : 'secondary'}>
                        {branch.is_active ? tCommon('active') : tCommon('inactive')}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-2">
                        <EditBranchDialog
                          branch={{ id: branch.id, name: branch.name, city: branch.city, phone: branch.phone, address: branch.address, address_en: branch.address_en ?? null }}
                        />
                        <form action={toggleBranch}>
                          <input type="hidden" name="id" value={branch.id} />
                          <input type="hidden" name="is_active" value={String(!branch.is_active)} />
                          <Button variant="outline" size="sm" type="submit">
                            {branch.is_active ? t('deactivate') : t('activate')}
                          </Button>
                        </form>
                        {staff.role === 'owner' ? (
                          <form action={deleteBranchAction}>
                            <input type="hidden" name="id" value={branch.id} />
                            <ConfirmSubmit
                              message={t('deleteBranchConfirm', { name: branch.name })}
                              className="inline-flex h-8 items-center rounded-md px-2 text-xs font-medium text-destructive hover:bg-destructive/10"
                            >
                              {tCommon('delete')}
                            </ConfirmSubmit>
                          </form>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

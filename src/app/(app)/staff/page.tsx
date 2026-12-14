import { getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { listBranches, listStaff } from '@/lib/repo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { InviteDialog } from './invite-dialog';
import { deleteStaffAction, saveStaffRolesAction, setStaffStatusAction, staffAccessLinkAction } from './actions';
import { LinkMaker } from '@/components/link-maker';
import { ConfirmSubmit } from '@/components/confirm-submit';

export const dynamic = 'force-dynamic';

const selectClass =
  'flex h-8 rounded-md border border-input bg-background px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ saved?: string; lastOwner?: string }> }) {
  const { staff } = await requireRole(['owner', 'manager']);
  const { saved, lastOwner } = await searchParams;
  const t = await getTranslations('staff');
  const tCommon = await getTranslations('common');
  const tRoles = await getTranslations('roles');

  const [rows, branches] = await Promise.all([listStaff(staff.merchant_id), listBranches(staff.merchant_id)]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <form id="staff-roles-form" action={saveStaffRolesAction}>
            <Button type="submit" size="sm" variant="outline">
              {tCommon('save')}
            </Button>
          </form>
          <InviteDialog branches={branches.filter((branch) => branch.is_active)} canInviteOwner={staff.role === 'owner'} />
        </div>
        {saved ? <p role="status" className="w-full text-sm text-emerald-700">{t('rolesSaved')}</p> : null}
        {lastOwner ? (
          <p role="alert" data-testid="last-owner" className="w-full text-sm text-red-700">
            {t('lastOwnerKept')}
          </p>
        ) : null}
      </div>

      <Card>
        <CardContent className="px-0 pt-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('fullName')}</TableHead>
                <TableHead>{tCommon('email')}</TableHead>
                <TableHead>{t('role')}</TableHead>
                <TableHead>{t('branch')}</TableHead>
                <TableHead>{tCommon('status')}</TableHead>
                <TableHead className="text-end">{tCommon('actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const isSelf = row.id === staff.id;
                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">
                      {row.full_name ?? '—'}
                      {isSelf ? (
                        <Badge variant="secondary" className="ms-2">
                          {t('you')}
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell dir="ltr" className="text-xs">
                      {row.email}
                    </TableCell>
                    <TableCell>
                      {isSelf || (row.role === 'owner' && staff.role !== 'owner') ? (
                        <Badge variant="outline">{tRoles(row.role)}</Badge>
                      ) : (
                        <select
                          key={`${row.id}-${row.role}`}
                          name={`role_${row.id}`}
                          form="staff-roles-form"
                          defaultValue={row.role}
                          className={selectClass}
                          aria-label={t('role')}
                        >
                          <option value="cashier">{tRoles('cashier')}</option>
                          <option value="manager">{tRoles('manager')}</option>
                          {staff.role === 'owner' ? <option value="owner">{tRoles('owner')}</option> : null}
                        </select>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.branch_name ?? tCommon('none')}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={row.status === 'active' ? 'success' : row.status === 'invited' ? 'warning' : 'secondary'}
                      >
                        {row.status === 'active'
                          ? tCommon('active')
                          : row.status === 'invited'
                            ? tCommon('pending')
                            : tCommon('inactive')}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        {!isSelf && (row.status === 'invited' || (staff.role === 'owner' && row.status === 'active' && row.user_id)) &&
                        (row.role !== 'owner' || staff.role === 'owner') ? (
                          <LinkMaker
                            action={staffAccessLinkAction}
                            id={row.id}
                            label={row.status === 'invited' ? t('inviteLink') : t('resetLink')}
                            note={row.status === 'invited' ? t('inviteLinkNote') : t('resetLinkNote')}
                            copyLabel={t('copyLink')}
                            copiedLabel={t('copied')}
                          />
                        ) : null}
                        {!isSelf && row.status !== 'invited' && (row.role !== 'owner' || staff.role === 'owner') ? (
                          <form action={setStaffStatusAction}>
                            <input type="hidden" name="id" value={row.id} />
                            <input type="hidden" name="status" value={row.status === 'active' ? 'disabled' : 'active'} />
                            <Button variant="outline" size="sm" type="submit">
                              {row.status === 'active' ? t('disable') : t('enable')}
                            </Button>
                          </form>
                        ) : null}
                        {staff.role === 'owner' && !isSelf ? (
                          <form action={deleteStaffAction}>
                            <input type="hidden" name="id" value={row.id} />
                            <ConfirmSubmit
                              message={t('removeConfirm', { name: row.full_name ?? row.email })}
                              className="inline-flex h-8 items-center rounded-md px-2 text-xs font-medium text-destructive hover:bg-destructive/10"
                            >
                              {t('remove')}
                            </ConfirmSubmit>
                          </form>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

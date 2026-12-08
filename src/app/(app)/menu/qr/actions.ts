'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { listBranchTables, listBranches, RepoError, saveBranchTables } from '@/lib/repo';

/**
 * Quick tables from the QR screen: "12" makes tables 1 to 12 for that branch.
 * Tables with other names (VIP, Garden 2...) are kept; numbered ones beyond
 * the new count are removed, so the count can go down as well as up.
 */
export async function setTableCountAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const branchId = String(formData.get('branchId') ?? '');
  const count = Math.floor(Number(formData.get('count')));
  if (!(await listBranches(merchant.id)).some((branch) => branch.id === branchId)) redirect('/menu/qr');
  if (!Number.isFinite(count) || count < 0 || count > 60) redirect('/menu/qr?tablesError=1');

  const current = await listBranchTables(merchant.id, branchId);
  const named = current.map((table) => table.label).filter((label) => !/^\d+$/.test(label));
  const numbered = Array.from({ length: count }, (_, index) => String(index + 1));
  try {
    await saveBranchTables(merchant.id, branchId, [...numbered, ...named].slice(0, 60));
  } catch (error) {
    if (error instanceof RepoError && error.code === 'plan_table_limit') redirect('/menu/qr?tablesError=limit');
    throw error;
  }
  revalidatePath('/menu/qr');
  revalidatePath('/settings/menu');
  redirect(`/menu/qr?saved=1#branch-${branchId}`);
}

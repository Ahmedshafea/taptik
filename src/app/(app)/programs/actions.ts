'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { requireRole } from '@/lib/auth';
import { createProgram, deleteProgram, RepoError } from '@/lib/repo';
import { syncProgramClass } from '@/lib/wallet/sync';

export async function createProgramAction(formData: FormData) {
  const { merchant } = await requireRole(['owner', 'manager']);

  const name = String(formData.get('name') ?? '').trim();
  const type = String(formData.get('type') ?? 'stamps') === 'points' ? 'points' : 'stamps';

  if (!name) redirect('/programs?msg=errors.name_required');

  const id = await createProgram(merchant.id, { name, type });
  after(async () => {
    await syncProgramClass(merchant.id, id);
  });
  revalidatePath('/programs');
  redirect(`/programs/${id}?msg=created`);
}

export async function deleteProgramAction(formData: FormData) {
  const { merchant } = await requireRole(['owner', 'manager']);
  const programId = String(formData.get('program_id') ?? '');

  try {
    await deleteProgram(merchant.id, programId);
  } catch (error) {
    const code = error instanceof RepoError ? error.code : 'unknown';
    redirect(`/programs?msg=errors.${code}`);
  }

  revalidatePath('/programs');
  redirect('/programs?msg=deleted');
}

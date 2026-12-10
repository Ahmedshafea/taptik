'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import {
  applyMenuImport,
  IMPORT_MAX_ROWS,
  ImportFileProblem,
  parseMenuFile,
  planMenuImport,
  type ImportFileError,
  type ImportPlan,
  type ImportResult,
  type ImportRow,
} from '@/lib/menu-import';

export type ImportState =
  | { step: 'idle' }
  | { step: 'error'; code: ImportFileError }
  | { step: 'preview'; fileName: string; plan: ImportPlan; rows: string }
  | { step: 'done'; result: ImportResult };

/** Reads the file and shows what it would change. Nothing is saved. */
export async function previewMenuImport(_previous: ImportState, formData: FormData): Promise<ImportState> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { step: 'error', code: 'empty' };
  try {
    const parsed = await parseMenuFile({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    const plan = await planMenuImport(merchant.id, parsed);
    return { step: 'preview', fileName: file.name.slice(0, 120), plan, rows: JSON.stringify(parsed.rows) };
  } catch (error) {
    if (error instanceof ImportFileProblem) return { step: 'error', code: error.code };
    throw error;
  }
}

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean ? clean.slice(0, max) : null;
};
const number = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null;

/** The rows come back from the browser: rebuild each one, so only clean values are saved. */
function rowsFromForm(raw: string): ImportRow[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const rows: ImportRow[] = [];
  for (const value of data.slice(0, IMPORT_MAX_ROWS)) {
    if (!value || typeof value !== 'object') continue;
    const row = value as Record<string, unknown>;
    const section = text(row.section_ar, 80);
    const item = text(row.item_ar, 120);
    if (!section || !item) continue;
    const prep = number(row.prep_minutes, 240);
    rows.push({
      line: Math.trunc(number(row.line, 1_000_000) ?? 0),
      section_ar: section,
      section_en: text(row.section_en, 80),
      item_ar: item,
      item_en: text(row.item_en, 120),
      description_ar: text(row.description_ar, 500),
      description_en: text(row.description_en, 500),
      price: number(row.price, 1_000_000),
      available: typeof row.available === 'boolean' ? row.available : null,
      badge: row.badge === 'new' || row.badge === 'featured' || row.badge === 'none' ? row.badge : null,
      prep_minutes: prep === null ? null : Math.trunc(prep),
    });
  }
  return rows;
}

/** Saves what the preview showed, against the menu as it is now. */
export async function confirmMenuImport(_previous: ImportState, formData: FormData): Promise<ImportState> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const rows = rowsFromForm(String(formData.get('rows') ?? ''));
  if (rows.length === 0) return { step: 'error', code: 'empty' };
  try {
    const result = await applyMenuImport(merchant.id, { rows, problems: [], columns: [] });
    revalidatePath('/menu');
    revalidatePath('/menu/items');
    return { step: 'done', result };
  } catch (error) {
    if (error instanceof ImportFileProblem) return { step: 'error', code: error.code };
    throw error;
  }
}

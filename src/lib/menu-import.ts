import { readSheet } from 'read-excel-file/node';
import { all, mutate, newId, one, withTransaction } from './db';
import { ts } from './repo/core';
import { planLimit } from './billing/entitlements';

/**
 * Menu import from a spreadsheet (.xlsx or .csv). The columns are the ones the
 * menu export writes, so a shop can export, edit in Excel and import back.
 * Arabic column titles work too.
 *
 * Matching: a section by its Arabic name; an item by its Arabic name, first in
 * the same section, then anywhere in the menu (then it moves to the new section).
 * Nothing that is missing from the file is deleted or hidden. An empty cell on an
 * existing item keeps what the item has; on a new item it means "none".
 */

export const IMPORT_MAX_ROWS = 1000;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;

export type ImportField =
  | 'section_ar'
  | 'section_en'
  | 'item_ar'
  | 'item_en'
  | 'description_ar'
  | 'description_en'
  | 'price'
  | 'available'
  | 'badge'
  | 'prep_minutes';

/** Column titles accepted for each field, compared after normalizing. */
const COLUMN_ALIASES: Record<ImportField, string[]> = {
  section_ar: ['section_ar', 'section', 'category', 'القسم', 'التصنيف', 'القسم بالعربي', 'التصنيف بالعربي'],
  section_en: ['section_en', 'category_en', 'القسم بالانجليزي', 'التصنيف بالانجليزي'],
  item_ar: ['item_ar', 'item', 'name', 'name_ar', 'الصنف', 'اسم الصنف', 'الصنف بالعربي', 'الاسم'],
  item_en: ['item_en', 'name_en', 'الصنف بالانجليزي', 'اسم الصنف بالانجليزي'],
  description_ar: ['description_ar', 'description', 'الوصف', 'الوصف بالعربي'],
  description_en: ['description_en', 'الوصف بالانجليزي'],
  price: ['price', 'السعر'],
  available: ['available', 'متاح', 'متوفر'],
  badge: ['badge', 'علامة', 'الشارة'],
  prep_minutes: ['prep_minutes', 'prep', 'وقت التحضير', 'دقائق التحضير'],
};

/** The columns of the template, in order, with their Arabic titles. */
export const TEMPLATE_COLUMNS: { field: ImportField; title: string; width: number }[] = [
  { field: 'section_ar', title: 'القسم', width: 18 },
  { field: 'item_ar', title: 'الصنف', width: 22 },
  { field: 'price', title: 'السعر', width: 9 },
  { field: 'description_ar', title: 'الوصف', width: 32 },
  { field: 'section_en', title: 'القسم بالانجليزي', width: 18 },
  { field: 'item_en', title: 'الصنف بالانجليزي', width: 22 },
  { field: 'description_en', title: 'الوصف بالانجليزي', width: 32 },
  { field: 'available', title: 'متاح', width: 8 },
  { field: 'badge', title: 'علامة', width: 10 },
  { field: 'prep_minutes', title: 'وقت التحضير', width: 12 },
];

export type ImportErrorCode =
  | 'noItemName'
  | 'noSection'
  | 'noPrice'
  | 'badPrice'
  | 'badAvailable'
  | 'badBadge'
  | 'badPrep'
  | 'tooLong'
  | 'duplicate';

export interface ImportRow {
  /** row number in the file, counting the title row as 1 */
  line: number;
  section_ar: string;
  section_en: string | null;
  item_ar: string;
  item_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  /** null: empty cell */
  price: number | null;
  available: boolean | null;
  badge: 'new' | 'featured' | 'none' | null;
  prep_minutes: number | null;
}

export interface ImportProblem {
  line: number;
  code: ImportErrorCode;
  value?: string;
}

export interface ParsedImport {
  rows: ImportRow[];
  problems: ImportProblem[];
  /** columns found in the file, for the preview */
  columns: ImportField[];
}

export type ImportFileError = 'empty' | 'tooBig' | 'tooManyRows' | 'unreadable' | 'noNameColumn' | 'wrongType' | 'overLimit';

export class ImportFileProblem extends Error {
  constructor(public code: ImportFileError) {
    super(code);
  }
}

// ---------------------------------------------------------------------------
// reading

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

function westernDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const a = ARABIC_DIGITS.indexOf(digit);
    return String(a >= 0 ? a : PERSIAN_DIGITS.indexOf(digit));
  });
}

/** For comparing names and titles: spaces, case and the usual Arabic letter variants. */
export function normalizeKey(value: string): string {
  return westernDigits(value)
    .normalize('NFKC')
    .replace(/[ً-ٰٟـ]/g, '') // tashkeel and tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const ALIAS_LOOKUP = new Map<string, ImportField>();
for (const [field, aliases] of Object.entries(COLUMN_ALIASES) as [ImportField, string[]][]) {
  for (const alias of aliases) ALIAS_LOOKUP.set(normalizeKey(alias), field);
}

/** A small CSV reader: quotes, doubled quotes, line breaks inside quotes, and , ; or tab. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const counts = { ',': 0, ';': 0, '\t': 0 } as Record<string, number>;
  let quoted = false;
  for (const char of firstLine) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char in counts) counts[char] += 1;
  }
  const delimiter = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]![1] > 0
    ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0]![0]
    : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else inQuotes = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell === '') inQuotes = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

async function readCells(file: { name: string; bytes: Uint8Array }): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    return parseCsv(new TextDecoder('utf-8').decode(file.bytes));
  }
  if (!name.endsWith('.xlsx')) throw new ImportFileProblem('wrongType');
  try {
    const data = await readSheet(Buffer.from(file.bytes));
    return data.map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (cell instanceof Date) return cell.toISOString().slice(0, 10);
        return String(cell);
      })
    );
  } catch {
    throw new ImportFileProblem('unreadable');
  }
}

const clean = (value: string | undefined, max: number): string | null => {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
};

function parsePrice(raw: string): number | 'bad' | null {
  const text = westernDigits(raw).replace(/[٫]/g, '.').replace(/[٬,](?=\d{3}\b)/g, '').replace(/,/g, '.').trim();
  if (!text) return null;
  const match = text.match(/-?\d+(\.\d+)?/);
  if (!match) return 'bad';
  const value = Number(match[0]);
  if (!Number.isFinite(value) || value < 0 || value > 1_000_000) return 'bad';
  return Math.round(value * 100) / 100;
}

const YES = new Set(['yes', 'y', 'true', '1', 'نعم', 'اه', 'ايوه', 'متاح', 'متوفر', 'موجود']);
const NO = new Set(['no', 'n', 'false', '0', 'لا', 'غير متاح', 'مش متاح', 'غير متوفر', 'خلصان', 'نفذ']);

function parseAvailable(raw: string): boolean | 'bad' | null {
  const key = normalizeKey(raw);
  if (!key) return null;
  if (YES.has(key)) return true;
  if (NO.has(key)) return false;
  return 'bad';
}

function parseBadge(raw: string): ImportRow['badge'] | 'bad' {
  const key = normalizeKey(raw);
  if (!key) return null;
  if (['new', 'جديد'].includes(key)) return 'new';
  if (['featured', 'مميز', 'الاكثر طلبا', 'الاكثر مبيعا'].includes(key)) return 'featured';
  if (['none', '-', 'بدون', 'لا'].includes(key)) return 'none';
  return 'bad';
}

/** Reads the file and checks every row. Nothing is saved here. */
export async function parseMenuFile(file: { name: string; bytes: Uint8Array }): Promise<ParsedImport> {
  if (file.bytes.byteLength === 0) throw new ImportFileProblem('empty');
  if (file.bytes.byteLength > IMPORT_MAX_BYTES) throw new ImportFileProblem('tooBig');

  // blank rows stay in place so the row numbers match what Excel shows
  const cells = await readCells(file);
  const isBlank = (row: string[]) => !row.some((cell) => cell.trim() !== '');
  if (cells.every(isBlank)) throw new ImportFileProblem('empty');

  // the title row: the first row that names the item column (a title or two above it is fine)
  let headerIndex = -1;
  let map = new Map<number, ImportField>();
  for (let r = 0, looked = 0; r < cells.length && looked < 5; r += 1) {
    if (isBlank(cells[r]!)) continue;
    looked += 1;
    const candidate = new Map<number, ImportField>();
    cells[r]!.forEach((title, c) => {
      const field = ALIAS_LOOKUP.get(normalizeKey(title));
      if (field && ![...candidate.values()].includes(field)) candidate.set(c, field);
    });
    if ([...candidate.values()].includes('item_ar')) {
      headerIndex = r;
      map = candidate;
      break;
    }
  }
  if (headerIndex < 0) throw new ImportFileProblem('noNameColumn');

  const body = cells.slice(headerIndex + 1);
  if (body.filter((row) => !isBlank(row)).length > IMPORT_MAX_ROWS) throw new ImportFileProblem('tooManyRows');

  const rows: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  const seen = new Map<string, number>();
  let lastSection = '';
  let lastSectionEn: string | null = null;

  body.forEach((raw, index) => {
    if (isBlank(raw)) return;
    const line = headerIndex + index + 2;
    const get = (field: ImportField) => {
      for (const [c, f] of map) if (f === field) return raw[c] ?? '';
      return '';
    };

    const item = clean(get('item_ar'), 120);
    // a section written once above its items still counts for the rows under it
    const sectionCell = clean(get('section_ar'), 80);
    if (sectionCell) {
      lastSection = sectionCell;
      lastSectionEn = clean(get('section_en'), 80);
    }
    if (!item) {
      // a row with only a section name opens that section
      if (!sectionCell) problems.push({ line, code: 'noItemName' });
      return;
    }
    if ((get('item_ar') ?? '').trim().length > 120 || (get('description_ar') ?? '').trim().length > 500) {
      problems.push({ line, code: 'tooLong' });
    }
    if (!lastSection) {
      problems.push({ line, code: 'noSection', value: item });
      return;
    }

    const price = parsePrice(get('price'));
    const available = parseAvailable(get('available'));
    const badge = parseBadge(get('badge'));
    const prepRaw = westernDigits(get('prep_minutes')).trim();
    const prep = prepRaw === '' ? null : Number(prepRaw);

    let bad = false;
    if (price === 'bad') {
      problems.push({ line, code: 'badPrice', value: get('price') });
      bad = true;
    }
    if (available === 'bad') {
      problems.push({ line, code: 'badAvailable', value: get('available') });
      bad = true;
    }
    if (badge === 'bad') {
      problems.push({ line, code: 'badBadge', value: get('badge') });
      bad = true;
    }
    if (prep !== null && (!Number.isInteger(prep) || prep < 0 || prep > 240)) {
      problems.push({ line, code: 'badPrep', value: prepRaw });
      bad = true;
    }
    const key = `${normalizeKey(lastSection)}|${normalizeKey(item)}`;
    if (seen.has(key)) {
      problems.push({ line, code: 'duplicate', value: item });
      bad = true;
    }
    if (bad) return;
    seen.set(key, line);

    rows.push({
      line,
      section_ar: lastSection,
      section_en: lastSectionEn,
      item_ar: item,
      item_en: clean(get('item_en'), 120),
      description_ar: clean(get('description_ar'), 500),
      description_en: clean(get('description_en'), 500),
      price: price as number | null,
      available: available as boolean | null,
      badge: badge as ImportRow['badge'],
      prep_minutes: prep,
    });
  });

  return { rows, problems, columns: [...new Set(map.values())] };
}

// ---------------------------------------------------------------------------
// planning: what the file would change

type ChangeField = 'section' | 'name_en' | 'description_ar' | 'description_en' | 'price' | 'available' | 'badge' | 'prep_minutes';

export interface PlannedItem {
  line: number;
  name: string;
  section: string;
  price: number | null;
  /** existing item: the fields that change, with the old and new value */
  changes?: { field: ChangeField; from: string; to: string }[];
  itemId?: string;
}

export interface ImportPlan {
  newSections: string[];
  newItems: PlannedItem[];
  updatedItems: PlannedItem[];
  unchanged: number;
  problems: ImportProblem[];
  /** new items over the plan's item limit */
  overLimitBy: number;
  itemLimit: number | null;
}

interface ExistingItem {
  id: string;
  section_id: string;
  name_ar: string;
  name_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  price: number;
  is_available: number;
  badge: string | null;
  prep_minutes: number | null;
}

async function loadMenu(merchantId: string) {
  const [sections, items] = await Promise.all([
    all<{ id: string; name_ar: string; name_en: string | null }>(
      'select id, name_ar, name_en from menu_sections where merchant_id = ? order by sort_order asc, created_at asc',
      [merchantId]
    ),
    all<ExistingItem>(
      `select id, section_id, name_ar, name_en, description_ar, description_en, price::float as price, is_available, badge, prep_minutes
         from menu_items where merchant_id = ? order by sort_order asc, created_at asc`,
      [merchantId]
    ),
  ]);
  return { sections, items };
}

const show = (value: unknown) => (value === null || value === undefined || value === '' ? '—' : String(value));

export async function planMenuImport(merchantId: string, parsed: ParsedImport): Promise<ImportPlan> {
  const { sections, items } = await loadMenu(merchantId);
  const sectionByKey = new Map(sections.map((section) => [normalizeKey(section.name_ar), section]));
  const sectionName = new Map(sections.map((section) => [section.id, section.name_ar]));

  const newSections: string[] = [];
  const newItems: PlannedItem[] = [];
  const updatedItems: PlannedItem[] = [];
  let unchanged = 0;
  const claimed = new Set<string>();

  for (const row of parsed.rows) {
    const sectionKey = normalizeKey(row.section_ar);
    const section = sectionByKey.get(sectionKey);
    if (!section && !newSections.some((name) => normalizeKey(name) === sectionKey)) newSections.push(row.section_ar);

    const nameKey = normalizeKey(row.item_ar);
    const existing =
      items.find((item) => !claimed.has(item.id) && item.section_id === section?.id && normalizeKey(item.name_ar) === nameKey) ??
      items.find((item) => !claimed.has(item.id) && normalizeKey(item.name_ar) === nameKey);

    if (!existing) {
      if (row.price === null) {
        parsed.problems.push({ line: row.line, code: 'noPrice', value: row.item_ar });
        continue;
      }
      newItems.push({ line: row.line, name: row.item_ar, section: section?.name_ar ?? row.section_ar, price: row.price });
      continue;
    }
    claimed.add(existing.id);

    const changes: NonNullable<PlannedItem['changes']> = [];
    if (existing.section_id !== section?.id) {
      changes.push({ field: 'section', from: sectionName.get(existing.section_id) ?? '—', to: row.section_ar });
    }
    if (row.item_en !== null && row.item_en !== existing.name_en) changes.push({ field: 'name_en', from: show(existing.name_en), to: row.item_en });
    if (row.description_ar !== null && row.description_ar !== existing.description_ar)
      changes.push({ field: 'description_ar', from: show(existing.description_ar), to: row.description_ar });
    if (row.description_en !== null && row.description_en !== existing.description_en)
      changes.push({ field: 'description_en', from: show(existing.description_en), to: row.description_en });
    if (row.price !== null && Math.abs(row.price - Number(existing.price)) > 0.001)
      changes.push({ field: 'price', from: show(Number(existing.price)), to: show(row.price) });
    if (row.available !== null && row.available !== (existing.is_available === 1))
      changes.push({ field: 'available', from: existing.is_available === 1 ? 'yes' : 'no', to: row.available ? 'yes' : 'no' });
    const badge = row.badge === 'none' ? null : row.badge;
    if (row.badge !== null && badge !== existing.badge) changes.push({ field: 'badge', from: show(existing.badge), to: show(badge) });
    if (row.prep_minutes !== null && row.prep_minutes !== existing.prep_minutes)
      changes.push({ field: 'prep_minutes', from: show(existing.prep_minutes), to: show(row.prep_minutes) });

    if (changes.length === 0) unchanged += 1;
    else updatedItems.push({ line: row.line, name: existing.name_ar, section: row.section_ar, price: row.price, changes, itemId: existing.id });
  }

  const itemLimit = await planLimit(merchantId, 'items');
  const overLimitBy = itemLimit === null ? 0 : Math.max(0, items.length + newItems.length - itemLimit);

  return {
    newSections,
    newItems,
    updatedItems,
    unchanged,
    problems: parsed.problems.sort((a, b) => a.line - b.line),
    overLimitBy,
    itemLimit,
  };
}

// ---------------------------------------------------------------------------
// applying

export interface ImportResult {
  sections: number;
  added: number;
  updated: number;
}

/**
 * Saves the rows: new sections at the end of the menu, new items at the end of
 * their section, changed fields on existing items. One transaction: all or nothing.
 * The plan is worked out again here from the rows, against the menu as it is now.
 */
export async function applyMenuImport(merchantId: string, parsed: ParsedImport): Promise<ImportResult> {
  const plan = await planMenuImport(merchantId, { ...parsed, problems: [] });
  if (plan.overLimitBy > 0) throw new ImportFileProblem('overLimit');

  return withTransaction(async (tx) => {
    const time = ts();
    const { sections, items } = await loadMenu(merchantId);
    const sectionIds = new Map(sections.map((section) => [normalizeKey(section.name_ar), section.id]));
    const lastSection = await one<{ n: number }>('select coalesce(max(sort_order), 0) as n from menu_sections where merchant_id = ?', [merchantId]);
    let sectionOrder = Number(lastSection?.n ?? 0);
    let sectionsAdded = 0;

    const sectionFor = async (row: ImportRow): Promise<string> => {
      const key = normalizeKey(row.section_ar);
      const found = sectionIds.get(key);
      if (found) return found;
      const id = newId();
      sectionOrder += 1;
      await mutate(
        tx,
        `insert into menu_sections (id, merchant_id, name_ar, name_en, icon, sort_order, is_active, created_at, updated_at)
         values (?, ?, ?, ?, null, ?, 1, ?, ?)`,
        [id, merchantId, row.section_ar, row.section_en, sectionOrder, time, time]
      );
      sectionIds.set(key, id);
      sectionsAdded += 1;
      return id;
    };

    const itemOrder = new Map<string, number>();
    const nextOrder = async (sectionId: string) => {
      if (!itemOrder.has(sectionId)) {
        const last = await one<{ n: number }>(
          'select coalesce(max(sort_order), 0) as n from menu_items where merchant_id = ? and section_id = ?',
          [merchantId, sectionId]
        );
        itemOrder.set(sectionId, Number(last?.n ?? 0));
      }
      const next = itemOrder.get(sectionId)! + 1;
      itemOrder.set(sectionId, next);
      return next;
    };

    const byLine = new Map(parsed.rows.map((row) => [row.line, row]));
    const existingById = new Map(items.map((item) => [item.id, item]));
    let added = 0;
    let updated = 0;

    for (const planned of plan.newItems) {
      const row = byLine.get(planned.line)!;
      const sectionId = await sectionFor(row);
      await mutate(
        tx,
        `insert into menu_items (id, merchant_id, section_id, name_ar, name_en, description_ar, description_en, price,
                                 image_url, badge, prep_minutes, calories, is_available, sort_order, created_at, updated_at, icon)
         values (?, ?, ?, ?, ?, ?, ?, ?, null, ?, ?, null, ?, ?, ?, ?, null)`,
        [
          newId(),
          merchantId,
          sectionId,
          row.item_ar,
          row.item_en,
          row.description_ar,
          row.description_en,
          row.price ?? 0,
          row.badge === 'none' ? null : row.badge,
          row.prep_minutes,
          row.available === false ? 0 : 1,
          await nextOrder(sectionId),
          time,
          time,
        ]
      );
      added += 1;
    }

    for (const planned of plan.updatedItems) {
      const row = byLine.get(planned.line)!;
      const current = existingById.get(planned.itemId!)!;
      const sectionId = await sectionFor(row);
      const moved = sectionId !== current.section_id;
      await mutate(
        tx,
        `update menu_items
            set section_id = ?, name_en = ?, description_ar = ?, description_en = ?, price = ?, is_available = ?,
                badge = ?, prep_minutes = ?, sort_order = coalesce(?, sort_order), updated_at = ?
          where id = ? and merchant_id = ?`,
        [
          sectionId,
          row.item_en ?? current.name_en,
          row.description_ar ?? current.description_ar,
          row.description_en ?? current.description_en,
          row.price ?? current.price,
          row.available === null ? current.is_available : row.available ? 1 : 0,
          row.badge === null ? current.badge : row.badge === 'none' ? null : row.badge,
          row.prep_minutes ?? current.prep_minutes,
          moved ? await nextOrder(sectionId) : null,
          time,
          current.id,
          merchantId,
        ]
      );
      updated += 1;
    }

    return { sections: sectionsAdded, added, updated };
  });
}

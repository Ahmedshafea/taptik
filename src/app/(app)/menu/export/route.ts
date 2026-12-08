import { appContextOrNull } from '@/lib/auth';
import { csvResponse } from '@/lib/csv';
import { listMenu } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The shop's own menu as a spreadsheet, so nobody is locked in to us for their data. */
export async function GET() {
  const context = await appContextOrNull();
  if (!context) return new Response('unauthorized', { status: 401 });
  if (context.staff.role !== 'owner' && context.staff.role !== 'manager') return new Response('forbidden', { status: 403 });

  const sections = await listMenu(context.merchant.id);
  const header = ['section_ar', 'section_en', 'item_ar', 'item_en', 'description_ar', 'description_en', 'price', 'available', 'badge', 'prep_minutes', 'options'];
  const body: (string | number | null)[][] = [];
  for (const section of sections) {
    for (const item of section.items) {
      const options = (item.option_groups ?? [])
        .map((group) => `${group.name_ar}: ${(group.options ?? []).map((option) => option.name_ar).join(' / ')}`)
        .join(' | ');
      body.push([
        section.name_ar,
        section.name_en,
        item.name_ar,
        item.name_en,
        item.description_ar,
        item.description_en,
        item.price,
        item.is_available ? 'yes' : 'no',
        item.badge,
        item.prep_minutes,
        options,
      ]);
    }
  }

  return csvResponse('menu', header, body);
}

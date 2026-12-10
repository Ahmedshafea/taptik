import { appContextOrNull } from '@/lib/auth';
import { listMenu } from '@/lib/repo';
import { TEMPLATE_COLUMNS } from '@/lib/menu-import';
import { xlsxResponse, type XlsxCell } from '@/lib/xlsx-write';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HELP: string[][] = [
  ['إزاي تملا الملف'],
  ['كل صف = صنف واحد. القسم والصنف والسعر هم الأساس، والباقي اختياري.'],
  ['ممكن تكتب اسم القسم مرة واحدة فوق أصنافه، والصفوف اللي تحته بتتحط في نفس القسم.'],
  ['السعر رقم بس، والأرقام العربي زي ٢٥ تنفع.'],
  ['متاح: نعم أو لا. لو سبتها فاضية الصنف الجديد بيبقى متاح.'],
  ['علامة: جديد أو مميز أو بدون.'],
  ['وقت التحضير بالدقايق.'],
  ['الصنف الموجود بنفس الاسم بيتعدّل، والجديد بيتضاف. مفيش حاجة بتتمسح، والخانة الفاضية بتسيب القيمة القديمة زي ما هي.'],
  ['قبل الحفظ هتشوف كل اللي هيتضاف ويتعدّل.'],
];

/**
 * ?current=1: the shop's menu in the import columns, to edit and import back.
 * Otherwise an empty template with two example rows and a help sheet.
 */
export async function GET(request: Request) {
  const context = await appContextOrNull();
  if (!context) return new Response('unauthorized', { status: 401 });
  if (context.staff.role !== 'owner' && context.staff.role !== 'manager') return new Response('forbidden', { status: 403 });

  const header = TEMPLATE_COLUMNS.map((column) => column.title);
  const widths = TEMPLATE_COLUMNS.map((column) => column.width);
  const current = new URL(request.url).searchParams.get('current') === '1';

  let rows: XlsxCell[][];
  if (current) {
    const sections = await listMenu(context.merchant.id);
    rows = sections.flatMap((section) =>
      section.items.map((item) => {
        const value: Record<string, XlsxCell> = {
          section_ar: section.name_ar,
          section_en: section.name_en,
          item_ar: item.name_ar,
          item_en: item.name_en,
          description_ar: item.description_ar,
          description_en: item.description_en,
          price: Number(item.price),
          available: item.is_available ? 'نعم' : 'لا',
          badge: item.badge === 'new' ? 'جديد' : item.badge === 'featured' ? 'مميز' : '',
          prep_minutes: item.prep_minutes,
        };
        return TEMPLATE_COLUMNS.map((column) => value[column.field]);
      })
    );
  } else {
    const example: Record<string, XlsxCell>[] = [
      { section_ar: 'مشروبات ساخنة', item_ar: 'شاي', price: 20, description_ar: 'شاي أحمر بالنعناع', available: 'نعم', prep_minutes: 3 },
      { section_ar: '', item_ar: 'قهوة تركي', price: 35, badge: 'مميز', prep_minutes: 5 },
      { section_ar: 'حلويات', section_en: 'Desserts', item_ar: 'كنافة', item_en: 'Kunafa', price: 60, badge: 'جديد' },
    ];
    rows = example.map((value) => TEMPLATE_COLUMNS.map((column) => value[column.field]));
  }

  return xlsxResponse(current ? 'menu' : 'menu-template', [
    { name: 'المنيو', rows: [header, ...rows], widths, rtl: true, header: true },
    { name: 'طريقة الملء', rows: HELP, widths: [100], rtl: true, header: true },
  ]);
}

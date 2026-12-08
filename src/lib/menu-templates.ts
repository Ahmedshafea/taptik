/**
 * Menu templates the restaurant owner picks from (Menu settings). Each one is a
 * palette and a font pairing plus a choice of header, category navigation and
 * item card, so every template keeps the same ordering, delivery, loyalty and
 * rating features. Colours and fonts come from the owner's reference designs.
 */

export type HeaderStyle = 'cover' | 'centered' | 'split' | 'compact';
export type NavStyle = 'pills' | 'underline' | 'tiles' | 'sidebar';
export type CardStyle = 'row' | 'tile' | 'list';

export interface MenuTemplate {
  id: string;
  nameAr: string;
  nameEn: string;
  /** Who it suits, shown under the name in the gallery. */
  forAr: string;
  forEn: string;
  dark: boolean;
  colors: {
    bg: string;
    card: string;
    soft: string;
    fg: string;
    muted: string;
    border: string;
    primary: string;
    onPrimary: string;
    accent: string;
  };
  fonts: { display: string; body: string };
  radius: string;
  header: HeaderStyle;
  nav: NavStyle;
  card: CardStyle;
  /** With "All" selected, show each category under its own heading. */
  grouped: boolean;
  /** Category headings as "أولاً · المقبلات" (fine dining). */
  numbered: boolean;
  /** A thin frame around the whole page (fine dining). */
  framed: boolean;
}

export const DEFAULT_MENU_TEMPLATE = 'classic';

export const MENU_TEMPLATES: MenuTemplate[] = [
  {
    id: 'classic',
    nameAr: 'الكلاسيكي',
    nameEn: 'Classic',
    forAr: 'يناسب أي مطعم أو كافيه، بلون مطعمك',
    forEn: 'Fits any restaurant or café, in your colour',
    dark: false,
    colors: { bg: '#f8fafc', card: '#ffffff', soft: '#f1f5f9', fg: '#0f172a', muted: '#64748b', border: '#e2e8f0', primary: '', onPrimary: '', accent: '#f59e0b' },
    fonts: { display: "'Cairo'", body: "'Cairo'" },
    radius: '1rem',
    header: 'cover',
    nav: 'pills',
    card: 'row',
    grouped: false,
    numbered: false,
    framed: false,
  },
  {
    id: 'visual',
    nameAr: 'المرئي الحديث',
    nameEn: 'Modern visual',
    forAr: 'مطاعم الصور الكبيرة: بيتزا ومشاوي',
    forEn: 'Photo-led restaurants: pizza and grills',
    dark: false,
    colors: { bg: '#FAF7F2', card: '#FFFFFF', soft: '#F2ECE1', fg: '#1E1B18', muted: '#5C554E', border: '#E5DDD0', primary: '#B8432E', onPrimary: '#FFFFFF', accent: '#D9822B' },
    fonts: { display: "'Cairo'", body: "'IBM Plex Sans Arabic'" },
    radius: '0.75rem',
    header: 'cover',
    nav: 'pills',
    card: 'tile',
    grouped: false,
    numbered: false,
    framed: false,
  },
  {
    id: 'bistro',
    nameAr: 'البيسترو الفاخر',
    nameEn: 'Fine bistro',
    forAr: 'بيسترو ومطاعم هادية بخط عربي كلاسيكي',
    forEn: 'Bistros and quiet dining rooms',
    dark: false,
    colors: { bg: '#F9FAF6', card: '#FFFFFF', soft: '#EDEEEA', fg: '#1A1C1A', muted: '#5B605A', border: '#DCDED8', primary: '#183B1E', onPrimary: '#FFFFFF', accent: '#C87D32' },
    fonts: { display: "'Amiri'", body: "'Cairo'" },
    radius: '0.5rem',
    header: 'centered',
    nav: 'underline',
    card: 'list',
    grouped: true,
    numbered: false,
    framed: false,
  },
  {
    id: 'night',
    nameAr: 'الليلي الداكن',
    nameEn: 'Dark night',
    forAr: 'ستيك هاوس ولاونج ومشاوي الفحم',
    forEn: 'Steak houses, lounges and charcoal grills',
    dark: true,
    colors: { bg: '#141413', card: '#1E1E1C', soft: '#282724', fg: '#F5F2EB', muted: '#B5AFA4', border: '#33312D', primary: '#E59A3C', onPrimary: '#141413', accent: '#E59A3C' },
    fonts: { display: "'Readex Pro'", body: "'Tajawal'" },
    radius: '0.75rem',
    header: 'split',
    nav: 'sidebar',
    card: 'row',
    grouped: false,
    numbered: false,
    framed: false,
  },
  {
    id: 'coastal',
    nameAr: 'الساحلي المشرق',
    nameEn: 'Bright coastal',
    forAr: 'مأكولات بحرية ومطاعم متوسطية',
    forEn: 'Seafood and Mediterranean',
    dark: false,
    colors: { bg: '#F4F8F8', card: '#FFFFFF', soft: '#E6F1F1', fg: '#142626', muted: '#4B6363', border: '#D6E3E3', primary: '#0F6E6E', onPrimary: '#FFFFFF', accent: '#B83B19' },
    fonts: { display: "'Cairo'", body: "'IBM Plex Sans Arabic'" },
    radius: '1rem',
    header: 'cover',
    nav: 'pills',
    card: 'row',
    grouped: false,
    numbered: false,
    framed: false,
  },
  {
    id: 'bakery',
    nameAr: 'الكافيه والمخبز',
    nameEn: 'Café and bakery',
    forAr: 'كافيهات ومخابز وحلويات',
    forEn: 'Cafés, bakeries and sweets',
    dark: false,
    colors: { bg: '#F7F3ED', card: '#FFFDF9', soft: '#EFE8DE', fg: '#2A211B', muted: '#6E5F55', border: '#E6DDD1', primary: '#4A3222', onPrimary: '#FFFFFF', accent: '#5B7A4A' },
    fonts: { display: "'Readex Pro'", body: "'Tajawal'" },
    radius: '1.25rem',
    header: 'centered',
    nav: 'pills',
    card: 'row',
    grouped: false,
    numbered: false,
    framed: false,
  },
  {
    id: 'fastfood',
    nameAr: 'الوجبات السريعة',
    nameEn: 'Fast food',
    forAr: 'برجر وبيتزا وسندوتشات وطلبات سريعة',
    forEn: 'Burgers, pizza and quick orders',
    dark: false,
    colors: { bg: '#F4F4F5', card: '#FFFFFF', soft: '#F4F4F5', fg: '#18181B', muted: '#52525B', border: '#E4E4E7', primary: '#18181B', onPrimary: '#FFFFFF', accent: '#DC2626' },
    fonts: { display: "'Changa'", body: "'Cairo'" },
    radius: '0.75rem',
    header: 'compact',
    nav: 'tiles',
    card: 'tile',
    grouped: true,
    numbered: false,
    framed: false,
  },
  {
    id: 'asian',
    nameAr: 'العصري الأزرق',
    nameEn: 'Modern cobalt',
    forAr: 'مطاعم آسيوية وفيوجن وسوشي',
    forEn: 'Asian, fusion and sushi',
    dark: false,
    colors: { bg: '#FBFBFA', card: '#FFFFFF', soft: '#EFF6FF', fg: '#111827', muted: '#4B5563', border: '#E5E7EB', primary: '#1E3A8A', onPrimary: '#FFFFFF', accent: '#B91C1C' },
    fonts: { display: "'Cairo'", body: "'IBM Plex Sans Arabic'" },
    radius: '0.5rem',
    header: 'split',
    nav: 'pills',
    card: 'row',
    grouped: false,
    numbered: false,
    framed: false,
  },
  {
    id: 'finedining',
    nameAr: 'الضيافة الفاخرة',
    nameEn: 'Fine dining',
    forAr: 'مطاعم فاخرة وقوائم تذوق',
    forEn: 'Fine dining and tasting menus',
    dark: false,
    colors: { bg: '#FAF8F5', card: '#FFFFFF', soft: '#F3EEE8', fg: '#1F1618', muted: '#5E4E52', border: '#E5DCD4', primary: '#5B1828', onPrimary: '#FFFFFF', accent: '#7A5B21' },
    fonts: { display: "'Amiri'", body: "'Cairo'" },
    radius: '0.25rem',
    header: 'centered',
    nav: 'underline',
    card: 'list',
    grouped: true,
    numbered: true,
    framed: true,
  },
  {
    id: 'table',
    nameAr: 'منيو الطاولة',
    nameEn: 'Table QR',
    forAr: 'للطلب من الترابيزة بالـQR',
    forEn: 'Ordering from the table by QR',
    dark: false,
    colors: { bg: '#F2F6F2', card: '#FFFFFF', soft: '#DCFCE7', fg: '#142218', muted: '#47594B', border: '#D5E2D5', primary: '#166534', onPrimary: '#FFFFFF', accent: '#B45309' },
    fonts: { display: "'Readex Pro'", body: "'Tajawal'" },
    radius: '1rem',
    header: 'compact',
    nav: 'pills',
    card: 'row',
    grouped: false,
    numbered: false,
    framed: false,
  },
];

export function isMenuTemplateId(value: string | null | undefined): boolean {
  return Boolean(value && MENU_TEMPLATES.some((entry) => entry.id === value));
}

export function menuTemplateById(value: string | null | undefined): MenuTemplate {
  return MENU_TEMPLATES.find((entry) => entry.id === value) ?? MENU_TEMPLATES[0];
}

/** CSS variables the public menu reads; the brand colour is resolved by the page. */
export function menuTemplateCss(template: MenuTemplate): string {
  const c = template.colors;
  return [
    `--menu-bg:${c.bg}`,
    `--menu-card:${c.card}`,
    `--menu-soft:${c.soft}`,
    `--menu-fg:${c.fg}`,
    `--menu-muted:${c.muted}`,
    `--menu-border:${c.border}`,
    `--menu-accent:${c.accent}`,
    `--menu-radius:${template.radius}`,
    `--menu-font-display:${template.fonts.display}, 'Cairo', sans-serif`,
    `--menu-font-body:${template.fonts.body}, 'Cairo', sans-serif`,
  ].join(';');
}

const ORDINALS_AR = ['أولاً', 'ثانياً', 'ثالثاً', 'رابعاً', 'خامساً', 'سادساً', 'سابعاً', 'ثامناً', 'تاسعاً', 'عاشراً'];

/** "أولاً", "ثانياً"… for numbered headings; falls back to the number. */
export function ordinalAr(index: number): string {
  return ORDINALS_AR[index] ?? String(index + 1);
}

/**
 * Theme library: one palette colours the merchant dashboard and the customer
 * menu together. Every theme is a plain set of colours, so switching is a
 * single stored value and needs no rebuild.
 */

export interface ThemeColors {
  bg: string;
  card: string;
  fg: string;
  muted: string;
  border: string;
  primary: string;
  primaryFg: string;
  accent: string;
}

export interface Theme {
  id: string;
  nameAr: string;
  nameEn: string;
  app: ThemeColors;
  menu: ThemeColors;
  menuDark: boolean;
}

export const THEMES: Theme[] = [
  {
    id: 'olive',
    nameAr: 'زيتوني دافئ',
    nameEn: 'Warm olive',
    app: { bg: '#f7f5ee', card: '#ffffff', fg: '#26301a', muted: '#5f6656', border: '#e2e0d3', primary: '#44601c', primaryFg: '#ffffff', accent: '#eef0e0' },
    menu: { bg: '#161c12', card: '#222b1b', fg: '#f3f4ea', muted: '#aab397', border: '#334028', primary: '#c3d97a', primaryFg: '#161c12', accent: '#222b1b' },
    menuDark: true,
  },
  {
    id: 'navy-gold',
    nameAr: 'أزرق داكن وذهبي',
    nameEn: 'Navy and gold',
    app: { bg: '#f5f7fb', card: '#ffffff', fg: '#14213d', muted: '#556072', border: '#dde3ee', primary: '#1b2a4a', primaryFg: '#f6d98b', accent: '#eef2fa' },
    menu: { bg: '#0c1526', card: '#162238', fg: '#f2f4f8', muted: '#9ba9c0', border: '#24344f', primary: '#e2b553', primaryFg: '#1a1405', accent: '#162238' },
    menuDark: true,
  },
  {
    id: 'beige-navy',
    nameAr: 'بيج وكحلي',
    nameEn: 'Beige and navy',
    app: { bg: '#faf6ef', card: '#fffdf8', fg: '#1f2a44', muted: '#5d5a4f', border: '#e6dfd0', primary: '#1f2a44', primaryFg: '#ffffff', accent: '#f1e8d8' },
    menu: { bg: '#faf6ef', card: '#ffffff', fg: '#1f2a44', muted: '#5d5a4f', border: '#e6dfd0', primary: '#8a5f1a', primaryFg: '#ffffff', accent: '#f1e8d8' },
    menuDark: false,
  },
  {
    id: 'burgundy',
    nameAr: 'نبيتي',
    nameEn: 'Burgundy',
    app: { bg: '#fbf6f6', card: '#ffffff', fg: '#3b1220', muted: '#655357', border: '#ecdcdd', primary: '#7a1f36', primaryFg: '#ffffff', accent: '#f7e9ea' },
    menu: { bg: '#220b13', card: '#33121e', fg: '#fbeff1', muted: '#cfa9b2', border: '#4c1f2d', primary: '#f0b4bd', primaryFg: '#220b13', accent: '#33121e' },
    menuDark: true,
  },
  {
    id: 'mint',
    nameAr: 'أخضر فاتح',
    nameEn: 'Fresh mint',
    app: { bg: '#f4faf6', card: '#ffffff', fg: '#12352a', muted: '#4f6a5c', border: '#d9e9de', primary: '#146b4b', primaryFg: '#ffffff', accent: '#e6f4ec' },
    menu: { bg: '#f2faf5', card: '#ffffff', fg: '#10352a', muted: '#4f6a5c', border: '#d9e9de', primary: '#146b4b', primaryFg: '#ffffff', accent: '#e6f4ec' },
    menuDark: false,
  },
  {
    id: 'black-gold',
    nameAr: 'أسود وذهبي',
    nameEn: 'Black and gold',
    app: { bg: '#f6f6f5', card: '#ffffff', fg: '#171614', muted: '#5c5a55', border: '#e3e1dc', primary: '#1c1a17', primaryFg: '#e6c573', accent: '#efece4' },
    menu: { bg: '#0d0d0c', card: '#1b1a17', fg: '#f6f3ea', muted: '#b3ad9e', border: '#2e2b25', primary: '#e5c06e', primaryFg: '#14110a', accent: '#1b1a17' },
    menuDark: true,
  },
  {
    id: 'teal',
    nameAr: 'فيروزي',
    nameEn: 'Deep teal',
    app: { bg: '#f3f9f9', card: '#ffffff', fg: '#0f2f33', muted: '#4f6c6f', border: '#d6e6e6', primary: '#0f5f66', primaryFg: '#ffffff', accent: '#e4f2f2' },
    menu: { bg: '#062427', card: '#0d3437', fg: '#ebf7f7', muted: '#9fc3c3', border: '#1a4a4e', primary: '#7ad8d3', primaryFg: '#062427', accent: '#0d3437' },
    menuDark: true,
  },
  {
    id: 'rose',
    nameAr: 'وردي هادي',
    nameEn: 'Soft rose',
    app: { bg: '#fdf6f7', card: '#ffffff', fg: '#3a1e26', muted: '#6f5a60', border: '#eedde1', primary: '#a33a58', primaryFg: '#ffffff', accent: '#fbeaef' },
    menu: { bg: '#fff7f8', card: '#ffffff', fg: '#3a1e26', muted: '#6f5a60', border: '#eedde1', primary: '#a33a58', primaryFg: '#ffffff', accent: '#fbeaef' },
    menuDark: false,
  },
  {
    id: 'espresso',
    nameAr: 'قهوة وكريمة',
    nameEn: 'Espresso and cream',
    app: { bg: '#faf6f1', card: '#ffffff', fg: '#2b1d14', muted: '#76604f', border: '#ebdfd2', primary: '#6f4426', primaryFg: '#ffffff', accent: '#f3ebe1' },
    menu: { bg: '#f8f2ea', card: '#ffffff', fg: '#2b1d14', muted: '#7a6555', border: '#eadccd', primary: '#7a4a28', primaryFg: '#ffffff', accent: '#f3ebe1' },
    menuDark: false,
  },
  {
    id: 'terracotta',
    nameAr: 'طوبي دافي',
    nameEn: 'Terracotta',
    app: { bg: '#fdf7f3', card: '#ffffff', fg: '#2e1a12', muted: '#7b5f54', border: '#f0dfd5', primary: '#b84a24', primaryFg: '#ffffff', accent: '#fbece4' },
    menu: { bg: '#fdf6f1', card: '#ffffff', fg: '#2e1a12', muted: '#7d6157', border: '#f0dfd5', primary: '#c2512a', primaryFg: '#ffffff', accent: '#fbece4' },
    menuDark: false,
  },
];

export const DEFAULT_THEME = 'olive';

export function isThemeId(value: string | null | undefined): value is string {
  return Boolean(value && THEMES.some((theme) => theme.id === value));
}

export function themeById(value: string | null | undefined): Theme {
  return THEMES.find((theme) => theme.id === value) ?? THEMES[0];
}

function hexToHsl(hex: string): string {
  const raw = hex.replace('#', '');
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/** CSS variables for the dashboard shell, driven by one stored theme id. */
export function themeCss(value: string | null | undefined): string {
  const { app } = themeById(value);
  return [
    `--background:${hexToHsl(app.bg)}`,
    `--foreground:${hexToHsl(app.fg)}`,
    `--card:${hexToHsl(app.card)}`,
    `--card-foreground:${hexToHsl(app.fg)}`,
    `--popover:${hexToHsl(app.card)}`,
    `--popover-foreground:${hexToHsl(app.fg)}`,
    `--primary:${hexToHsl(app.primary)}`,
    `--primary-foreground:${hexToHsl(app.primaryFg)}`,
    `--secondary:${hexToHsl(app.accent)}`,
    `--secondary-foreground:${hexToHsl(app.fg)}`,
    `--muted:${hexToHsl(app.accent)}`,
    `--muted-foreground:${hexToHsl(app.muted)}`,
    `--accent:${hexToHsl(app.accent)}`,
    `--accent-foreground:${hexToHsl(app.primary)}`,
    `--border:${hexToHsl(app.border)}`,
    `--input:${hexToHsl(app.border)}`,
    `--ring:${hexToHsl(app.primary)}`,
  ].join(';');
}

/** CSS variables for the customer menu. */
export function menuThemeCss(value: string | null | undefined): string {
  const { menu } = themeById(value);
  return [
    `--menu-bg:${menu.bg}`,
    `--menu-card:${menu.card}`,
    `--menu-fg:${menu.fg}`,
    `--menu-muted:${menu.muted}`,
    `--menu-border:${menu.border}`,
    `--menu-primary:${menu.primary}`,
    `--menu-primary-fg:${menu.primaryFg}`,
  ].join(';');
}

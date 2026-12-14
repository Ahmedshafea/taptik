import type { ComponentType } from 'react';
import { useTranslations } from 'next-intl';
import type { MenuTemplate } from '@/lib/menu-templates';

/**
 * The public menu's category navigation: pills, underline or tiles (template.nav),
 * and the sidebar list on wide screens. Moved out of menu-order.tsx as they were.
 */
export type MenuCategory = { id: string; label: string; Icon: ComponentType<{ className?: string }>; count: number };

type NavProps = {
  template: MenuTemplate;
  categories: MenuCategory[];
  category: string;
  onPick: (id: string) => void;
  brand: string;
  onBrandText: string;
  muted: string;
  radius: string;
  display: string;
};

export function MenuCategoryNav({ template, categories, category, onPick, brand, onBrandText, muted, radius, display }: NavProps) {
  const t = useTranslations('publicMenu');
  const navPills = (
    <nav aria-label={t('categories')} className={`sticky top-0 z-20 border-b border-[var(--menu-border)] bg-[var(--menu-card)] shadow-sm ${template.nav === 'sidebar' ? 'lg:hidden' : ''}`}>
      <div className="no-scrollbar mx-auto flex w-full max-w-6xl items-center gap-2 overflow-x-auto px-4 py-3 sm:px-8">
        {categories.map(({ id, label, Icon }) => {
          const current = id === category;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={current}
              onClick={() => onPick(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-extrabold transition ${current ? 'shadow-sm' : 'bg-[var(--menu-soft)] text-[var(--menu-fg)] hover:opacity-80'}`}
              style={current ? { backgroundColor: brand, color: onBrandText } : undefined}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>
    </nav>
  );

  const navUnderline = (
    <nav aria-label={t('categories')} className="sticky top-0 z-20 border-b border-[var(--menu-border)] bg-[var(--menu-bg)]">
      <div className="no-scrollbar mx-auto flex w-full max-w-4xl justify-start gap-7 overflow-x-auto px-4 sm:justify-center sm:px-8">
        {categories.map(({ id, label }) => {
          const current = id === category;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={current}
              onClick={() => onPick(id)}
              className={`relative shrink-0 whitespace-nowrap py-3.5 text-sm transition ${current ? 'font-bold' : `font-medium ${muted}`}`}
            >
              {label}
              <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5" style={{ backgroundColor: brand, opacity: current ? 1 : 0 }} />
            </button>
          );
        })}
      </div>
    </nav>
  );

  const navTiles = (
    <nav aria-label={t('categories')} className="sticky top-0 z-20 border-b border-[var(--menu-border)] bg-[var(--menu-bg)]">
      <div className="no-scrollbar mx-auto flex w-full max-w-6xl gap-3 overflow-x-auto px-4 py-3 sm:px-8">
        {categories.map(({ id, label, Icon }) => {
          const current = id === category;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={current}
              onClick={() => onPick(id)}
              className={`flex min-w-[8.5rem] shrink-0 items-center gap-3 border p-3 text-start transition ${radius} ${current ? 'border-transparent shadow-md' : 'border-[var(--menu-border)] bg-[var(--menu-card)]'}`}
              style={current ? { backgroundColor: brand, color: onBrandText } : undefined}
            >
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${current ? 'bg-white/15' : 'bg-[var(--menu-soft)]'}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className={`${display} text-sm font-extrabold leading-tight`}>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );

  return template.nav === 'underline' ? navUnderline : template.nav === 'tiles' ? navTiles : navPills;
}

export function MenuCategorySidebar({ categories, category, onPick, brand, onBrandText, muted, radius }: NavProps) {
  const t = useTranslations('publicMenu');
  const sidebar = (
    <aside className={`sticky top-4 hidden self-start border border-[var(--menu-border)] bg-[var(--menu-card)] p-4 lg:block ${radius}`}>
      <p className={`mb-3 text-xs font-bold ${muted}`}>{t('categories')}</p>
      <div className="space-y-1">
        {categories.map(({ id, label, count: n }) => {
          const current = id === category;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={current}
              onClick={() => onPick(id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm transition ${current ? 'font-bold' : 'hover:bg-[var(--menu-soft)]'}`}
              style={current ? { backgroundColor: brand, color: onBrandText } : undefined}
            >
              <span>{label}</span>
              <span className="num text-xs opacity-70">{n}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );

  return sidebar;
}

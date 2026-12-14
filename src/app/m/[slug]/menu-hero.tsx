import type { ReactNode } from 'react';
import { MenuCover, type CoverLook } from '@/components/menu-cover';
import type { MenuTemplate } from '@/lib/menu-templates';

/**
 * The four header styles of the public menu (template.header): cover, centered,
 * split and compact. Moved out of menu-order.tsx as they were; the menu builds the
 * shared pieces (logo, info chips, search, table badge) and passes them in.
 */
export function MenuHero({
  template,
  name,
  welcome,
  cover,
  coverLook,
  heroGradient,
  tableBadge,
  localeSwitcher,
  logo,
  display,
  radius,
  muted,
  brand,
  onBrandText,
  promo,
  infoChips,
  searchBox,
}: {
  template: MenuTemplate;
  name: string;
  welcome: string;
  cover: string | null;
  coverLook: CoverLook;
  heroGradient: string;
  tableBadge: ReactNode;
  localeSwitcher: ReactNode;
  logo: (size: string, round?: boolean) => ReactNode;
  display: string;
  radius: string;
  muted: string;
  brand: string;
  onBrandText: string;
  promo: { title: string; text: string; sectionId: string | null } | null;
  infoChips: ReactNode;
  searchBox: ReactNode;
}) {
  const heroCover = (
    <section className="border-b border-[var(--menu-border)] bg-[var(--menu-card)]">
      {/* on a computer the photo sits at the content's width (about 3:1), so far less of it is cut */}
      <div className={cover ? 'mx-auto w-full max-w-6xl sm:px-8 sm:pt-5' : ''}>
        <div
          className={`relative w-full overflow-hidden ${cover ? 'h-44 sm:aspect-[3/1] sm:h-auto sm:rounded-2xl' : 'h-36 sm:h-48'}`}
          style={{ background: heroGradient }}
        >
          {cover ? (
            <>
              <MenuCover src={cover} look={coverLook} />
              {/* a light shade at the top only, so the buttons there stay readable */}
              <div aria-hidden className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/35 to-transparent" />
            </>
          ) : (
            <div aria-hidden className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(#ffffff 1.2px, transparent 1.2px)', backgroundSize: '20px 20px' }} />
          )}
          <div className={`absolute inset-x-0 top-3.5 mx-auto flex w-full items-center justify-between px-4 ${cover ? '' : 'max-w-6xl sm:px-8'}`}>
            {tableBadge ?? <span />}
            <span className="rounded-full bg-white/95 text-slate-800 shadow-sm [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-slate-800">{localeSwitcher}</span>
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-6xl px-4 pb-5 sm:px-8">
        <div className="relative z-10 -mt-10 flex flex-col gap-3.5 sm:-mt-12">
          <div className="flex items-end gap-3.5">
            {logo('h-20 w-20 sm:h-24 sm:w-24')}
            <h1 className={`min-w-0 flex-1 pb-1 text-xl font-black leading-snug sm:text-3xl ${display}`}>{name}</h1>
          </div>
          {welcome ? <p className={`text-sm font-semibold leading-7 ${muted}`}>{welcome}</p> : null}
          {infoChips ? <div className="border-t border-[var(--menu-border)] pt-3">{infoChips}</div> : null}
          {searchBox}
        </div>
      </div>
    </section>
  );

  const heroCentered = (
    <section className={`border-b border-[var(--menu-border)] ${template.framed ? '' : 'bg-[var(--menu-card)]'}`}>
      {cover ? (
        <div className="mx-auto w-full max-w-6xl sm:px-8 sm:pt-5">
          <div className="relative h-40 w-full overflow-hidden sm:aspect-[3/1] sm:h-auto sm:rounded-2xl">
            <MenuCover src={cover} look={coverLook} />
          </div>
        </div>
      ) : null}
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 pt-4 sm:px-8">
        {tableBadge ?? <span />}
        <span className="[&_button]:border-[var(--menu-border)] [&_button]:text-[var(--menu-fg)]">{localeSwitcher}</span>
      </div>
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 px-4 pb-8 pt-4 text-center sm:px-8">
        <div className={cover ? '-mt-14' : ''}>{logo('h-20 w-20', true)}</div>
        <div>
          <h1 className={`${display} text-4xl font-bold leading-tight sm:text-5xl`} style={{ color: template.numbered || template.card === 'list' ? brand : undefined }}>
            {name}
          </h1>
          {welcome ? <p className={`mx-auto mt-3 max-w-xl text-sm leading-7 ${muted}`}>{welcome}</p> : null}
        </div>
        {template.card === 'list' ? <span aria-hidden className="h-px w-24" style={{ backgroundColor: 'var(--menu-accent)' }} /> : null}
        {infoChips}
        {searchBox ? <div className="w-full max-w-xl">{searchBox}</div> : null}
      </div>
    </section>
  );

  const heroSplit = (
    <section className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-8 sm:pt-8">
      <div className="mb-4 flex items-center justify-between">
        {tableBadge ?? <span />}
        <span className="[&_button]:border-[var(--menu-border)] [&_button]:text-[var(--menu-fg)]">{localeSwitcher}</span>
      </div>
      <div className={`grid overflow-hidden border border-[var(--menu-border)] bg-[var(--menu-card)] md:grid-cols-12 ${radius}`}>
        <div className="flex flex-col justify-center gap-4 p-6 md:col-span-7 md:p-10">
          <div className="flex items-center gap-3">
            {logo('h-14 w-14')}
            {welcome ? <span className="text-xs font-bold" style={{ color: brand }}>{welcome}</span> : null}
          </div>
          <h1 className={`${display} text-3xl font-bold leading-tight sm:text-4xl`}>{name}</h1>
          {infoChips}
          {searchBox}
        </div>
        <div className={`relative order-first min-h-44 md:order-none md:col-span-5 md:min-h-56 ${cover ? 'block' : 'hidden md:block'}`} style={{ background: heroGradient }}>
          {cover ? (
            <MenuCover src={cover} look={coverLook} />
          ) : (
            <>
              <div aria-hidden className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(#ffffff 1.2px, transparent 1.2px)', backgroundSize: '20px 20px' }} />
              <span className="absolute inset-0 grid place-items-center text-[120px] font-black text-white/25">{name.trim().slice(0, 1)}</span>
            </>
          )}
        </div>
      </div>
    </section>
  );

  const heroCompact = (
    <section className="border-b border-[var(--menu-border)] bg-[var(--menu-card)]">
      {promo && template.nav === 'tiles' ? (
        <p className="px-4 py-2 text-center text-xs font-bold" style={{ backgroundColor: brand, color: onBrandText }}>
          {promo.title}
          {promo.text ? ` · ${promo.text}` : ''}
        </p>
      ) : null}
      {cover ? (
        <div className="mx-auto w-full max-w-6xl sm:px-8 sm:pt-4">
          <div className="relative h-32 w-full overflow-hidden sm:aspect-[4/1] sm:h-auto sm:rounded-2xl">
            <MenuCover src={cover} look={coverLook} />
          </div>
        </div>
      ) : null}
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          {logo('h-11 w-11')}
          <div className="min-w-0">
            <h1 className={`${display} truncate text-lg font-extrabold leading-tight`}>{name}</h1>
            {welcome ? <p className={`truncate text-[11px] ${muted}`}>{welcome}</p> : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {tableBadge}
          <span className="[&_button]:border-[var(--menu-border)] [&_button]:text-[var(--menu-fg)]">{localeSwitcher}</span>
        </div>
      </div>
      {infoChips || searchBox ? (
        <div className="mx-auto w-full max-w-6xl space-y-3 px-4 pb-4 sm:px-8">
          {infoChips}
          {searchBox}
        </div>
      ) : null}
    </section>
  );


  return { cover: heroCover, centered: heroCentered, split: heroSplit, compact: heroCompact }[template.header];
}

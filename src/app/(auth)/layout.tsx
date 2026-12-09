import { getLocale } from 'next-intl/server';
import { BrandLogo } from '@/components/brand-logo';
import { productTagline } from '@/lib/product';
import LocaleSwitcher from '@/components/locale-switcher';

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const tagline = await productTagline(locale);

  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <header className="flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2.5">
          <BrandLogo locale={locale} className="h-7" />
          <p className="hidden text-[11px] text-muted-foreground sm:block">{tagline}</p>
        </div>
        <LocaleSwitcher />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}

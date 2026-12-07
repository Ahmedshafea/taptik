import { getLocale } from 'next-intl/server';
import { ProductMark } from '@/components/product-mark';
import { productName, productTagline } from '@/lib/product';
import LocaleSwitcher from '@/components/locale-switcher';

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const appName = await productName(locale);
  const tagline = await productTagline(locale);

  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <header className="flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2">
          <ProductMark locale={locale} className="h-8 w-8 text-sm" />
          <div className="leading-tight">
            <p className="text-sm font-semibold">{appName}</p>
            <p className="text-[11px] text-muted-foreground">{tagline}</p>
          </div>
        </div>
        <LocaleSwitcher />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}

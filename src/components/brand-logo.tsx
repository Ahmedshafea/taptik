import { getProduct, productName } from '@/lib/product';
import { cn } from '@/lib/utils';

/**
 * The product logo as an image: the logo uploaded from the platform admin when
 * there is one, otherwise the TapTik wordmark bundled with the app.
 *
 * The caller sets the height (h-7, h-9, ...) so a header keeps the height it had
 * before, and the width follows the logo's own shape. In an RTL page the logo
 * sits on the right without extra rules, because it is the first item in the row.
 */
export async function BrandLogo({
  locale,
  className,
}: {
  locale?: string | null;
  className?: string;
}) {
  const product = await getProduct();
  const name = await productName(locale);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={product.logoUrl || '/brand/taptik-wordmark.svg'}
      alt={name}
      className={cn('w-auto max-w-full shrink-0 object-contain', className)}
    />
  );
}

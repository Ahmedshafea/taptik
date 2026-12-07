import { getProduct, productName } from '@/lib/product';
import { cn } from '@/lib/utils';

/**
 * The product's square mark: the uploaded logo when the admin set one,
 * otherwise the first letter of the product name. Server rendered, so the
 * name and logo always match the current platform settings.
 */
export async function ProductMark({
  locale,
  className,
}: {
  locale?: string | null;
  className?: string;
}) {
  const product = await getProduct();
  const name = await productName(locale);

  if (product.logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={product.logoUrl}
        alt={name}
        className={cn('shrink-0 rounded-lg bg-background object-contain', className)}
      />
    );
  }

  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-lg bg-primary font-bold text-primary-foreground',
        className
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}

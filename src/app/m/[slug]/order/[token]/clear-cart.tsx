'use client';

import { useEffect } from 'react';

/**
 * The order went through, so the cart it came from is finished. The menu saves the
 * cart in the browser so a guest can come back to it; without this the old lines
 * came back after a successful order and a second tap could send the same order again.
 */
export function ClearCart({ slug }: { slug: string }) {
  useEffect(() => {
    try {
      window.localStorage.removeItem(`menu-cart-v2:${slug}`);
      // the menu keeps the cart in memory too, and going back through the link reuses
      // that same page: tell it the cart is done, or the old lines come back
      window.dispatchEvent(new CustomEvent('menu-cart-cleared', { detail: { slug } }));
    } catch {
      // a browser that refuses storage simply has no saved cart to clear
    }
  }, [slug]);
  return null;
}

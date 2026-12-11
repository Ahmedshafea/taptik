import { redirect } from 'next/navigation';

/**
 * The old menu settings page was split by what each part is about: the look in
 * Menu → Look, the details in Menu → Details, the links and tables in Menu →
 * Links and QR, ordering in Orders → Settings, bookings in Bookings → Settings,
 * and the dashboard colours in Settings. Old links land on the right one.
 */
const HOME: Record<string, string> = {
  templates: '/menu/design',
  cover: '/menu/design#cover',
  'menu-link': '/menu/qr#menu-link',
  tables: '/menu/qr#tables',
  bookings: '/bookings/settings',
  orders: '/orders/settings',
};

export default async function OldMenuSettingsPage({ searchParams }: { searchParams: Promise<{ part?: string }> }) {
  const part = (await searchParams).part ?? '';
  redirect(HOME[part] ?? '/menu/design');
}

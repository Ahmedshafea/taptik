import { redirect } from 'next/navigation';

/** The cashier settings live with the rest of the ordering settings now. */
export default function OldCashierSettingsPage() {
  redirect('/orders/settings#cashier');
}

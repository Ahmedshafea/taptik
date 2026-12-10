/**
 * Service and VAT on an order, worked out the same way on the server (what is
 * stored) and in the cart (what the guest sees before sending).
 *
 * - Service is charged on dine-in orders only, as Egyptian cafés do.
 * - VAT is charged on the items plus the service, never on the delivery fee.
 * - When the shop's prices already include both, nothing is added: the amounts
 *   are only worked out of the price, so the receipt and the reports can show them.
 */

export interface ChargeRates {
  /** percent, 0-30 */
  taxRate: number;
  /** percent, 0-30 */
  serviceRate: number;
  /** true: menu prices already include service and VAT */
  included: boolean;
}

export interface OrderCharges {
  service: number;
  tax: number;
  /** what is added on top of the items (0 when prices include the charges) */
  added: number;
  /** the rates written on the order, so later merges and receipts use the same ones */
  taxRate: number;
  serviceRate: number;
  included: boolean;
}

export const MAX_CHARGE_RATE = 30;

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function cleanRate(value: unknown): number {
  const number = Number(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(number) || number <= 0) return 0;
  return round2(Math.min(MAX_CHARGE_RATE, number));
}

export function orderCharges(subtotal: number, mode: string, rates: ChargeRates): OrderCharges {
  const taxRate = cleanRate(rates.taxRate);
  const serviceRate = mode === 'dine_in' ? cleanRate(rates.serviceRate) : 0;
  const included = Boolean(rates.included);
  const base = Math.max(0, Number(subtotal) || 0);

  if (included) {
    // price = net × (1 + service) × (1 + VAT)
    const net = base / ((1 + serviceRate / 100) * (1 + taxRate / 100));
    const service = round2(net * (serviceRate / 100));
    const tax = round2((net + service) * (taxRate / 100));
    return { service, tax, added: 0, taxRate, serviceRate, included };
  }

  const service = round2(base * (serviceRate / 100));
  const tax = round2((base + service) * (taxRate / 100));
  return { service, tax, added: round2(service + tax), taxRate, serviceRate, included };
}

export function hasCharges(rates: ChargeRates): boolean {
  return cleanRate(rates.taxRate) > 0 || cleanRate(rates.serviceRate) > 0;
}

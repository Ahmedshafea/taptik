import { describe, expect, it } from 'vitest';
import { cleanRate, hasCharges, orderCharges } from '@/lib/charges';

describe('orderCharges: service and VAT on an order', () => {
  it('adds service (dine-in only) and VAT on items plus service', () => {
    const c = orderCharges(100, 'dine_in', { taxRate: 14, serviceRate: 12, included: false });
    expect(c.service).toBe(12);
    expect(c.tax).toBe(15.68); // 14% of 112
    expect(c.added).toBe(27.68);
  });

  it('charges no service on pickup or delivery', () => {
    const c = orderCharges(100, 'delivery', { taxRate: 14, serviceRate: 12, included: false });
    expect(c.service).toBe(0);
    expect(c.serviceRate).toBe(0);
    expect(c.tax).toBe(14);
  });

  it('adds nothing when prices already include the charges, but works them out of the price', () => {
    const c = orderCharges(127.68, 'dine_in', { taxRate: 14, serviceRate: 12, included: true });
    expect(c.added).toBe(0);
    expect(c.service).toBe(12);
    expect(c.tax).toBe(15.68);
  });

  it('never goes below zero and ignores a broken subtotal', () => {
    expect(orderCharges(-50, 'dine_in', { taxRate: 14, serviceRate: 12, included: false }).added).toBe(0);
    expect(orderCharges(Number.NaN, 'dine_in', { taxRate: 14, serviceRate: 0, included: false }).tax).toBe(0);
  });
});

describe('cleanRate', () => {
  it('reads a comma decimal, caps at 30% and drops nonsense', () => {
    expect(cleanRate('12,5')).toBe(12.5);
    expect(cleanRate(55)).toBe(30);
    expect(cleanRate(-3)).toBe(0);
    expect(cleanRate('abc')).toBe(0);
    expect(cleanRate(null)).toBe(0);
  });

  it('hasCharges is true only with a positive rate', () => {
    expect(hasCharges({ taxRate: 0, serviceRate: 0, included: false })).toBe(false);
    expect(hasCharges({ taxRate: 0, serviceRate: 10, included: false })).toBe(true);
  });
});

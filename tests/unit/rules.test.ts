import { describe, expect, it } from 'vitest';
import { isValidPhone, phoneKey } from '@/lib/phone';
import { safeNextPath } from '@/lib/security';
import { guestMatch, sameGuest } from '@/lib/repo/guest-orders';

describe('phone numbers', () => {
  it('accepts a local Egyptian number, with the country code, and in Arabic digits', () => {
    expect(isValidPhone('EG', '01012345678')).toBe(true);
    expect(isValidPhone('EG', '+20 101 234 5678')).toBe(true);
    expect(isValidPhone('EG', '٠١٠١٢٣٤٥٦٧٨')).toBe(true);
    expect(isValidPhone('EG', '01312345678')).toBe(false);
  });

  it('keys the same number the same way however it was typed', () => {
    expect(phoneKey('EG', '+201012345678')).toBe('01012345678');
    expect(phoneKey('EG', '01012345678')).toBe('01012345678');
    expect(phoneKey('SA', '966512345678')).toBe('0512345678');
    expect(phoneKey('EG', '')).toBeNull();
  });
});

describe('safeNextPath: only internal paths after sign-in', () => {
  it('keeps an internal path and refuses everything else', () => {
    expect(safeNextPath('/orders?x=1', '/d')).toBe('/orders?x=1');
    expect(safeNextPath('//evil.example', '/d')).toBe('/d');
    expect(safeNextPath('https://evil.example', '/d')).toBe('/d');
    expect(safeNextPath('/\\evil', '/d')).toBe('/d');
    expect(safeNextPath('/a b', '/d')).toBe('/d');
    expect(safeNextPath('', '/d')).toBe('/d');
  });
});

describe('which open order a guest joins', () => {
  it('a table joins by table; pickup and delivery by device or phone', () => {
    expect(guestMatch('dine_in', '5', '0101', 'dev')).toEqual({ table: '5', device: '', phone: '' });
    expect(guestMatch('pickup', '5', '0101', 'dev')).toEqual({ table: '', device: 'dev', phone: '0101' });
  });

  it('pickup and delivery need the very same name, phone (and address)', () => {
    const open = { customer_name: 'Sara', customer_phone: '+201012345678', delivery_address: 'Nasr City - 5' };
    expect(sameGuest('pickup', open, { name: ' sara ', phone: '01012345678', address: null })).toBe(true);
    expect(sameGuest('pickup', open, { name: 'Omar', phone: '01012345678', address: null })).toBe(false);
    expect(sameGuest('delivery', open, { name: 'Sara', phone: '01012345678', address: 'Maadi' })).toBe(false);
    expect(sameGuest('dine_in', open, { name: null, phone: null, address: null })).toBe(true);
  });
});

describe('phone numbers written with 00 and the country code', () => {
  it('accepts 0020 and 00966 forms', () => {
    expect(isValidPhone('EG', '00201012345678')).toBe(true);
    expect(isValidPhone('SA', '00966512345678')).toBe(true);
    expect(isValidPhone('SA', '+966 51 234 5678')).toBe(true);
  });
});

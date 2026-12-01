import { normalizePhone } from './phone.util';

describe('normalizePhone', () => {
  it('should normalize 10 digit phones', () => {
    expect(normalizePhone('5550100199')).toBe('+15550100199');
    expect(normalizePhone('(555) 010-0199')).toBe('+15550100199');
    expect(normalizePhone('555-010-0199')).toBe('+15550100199');
    expect(normalizePhone(' 555 010 0199 ')).toBe('+15550100199');
  });

  it('should normalize 11 digit phones starting with 1', () => {
    expect(normalizePhone('+1 555-010-0199')).toBe('+15550100199');
    expect(normalizePhone('15550100199')).toBe('+15550100199');
  });

  it('should return empty string if null or undefined', () => {
    expect(normalizePhone(null as unknown as string)).toBe('');
    expect(normalizePhone(undefined as unknown as string)).toBe('');
    expect(normalizePhone('')).toBe('');
  });

  it('should fallback for unexpected formats by keeping digits and adding +', () => {
    expect(normalizePhone('123')).toBe('+123'); // fallback
    expect(normalizePhone('2 555 010 0199')).toBe('+25550100199'); // 11 digits not starting with 1
  });
});

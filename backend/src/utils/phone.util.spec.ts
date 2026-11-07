import { normalizePhone } from './phone.util';

describe('normalizePhone', () => {
  it('should normalize 10 digit phones', () => {
    expect(normalizePhone('2025550199')).toBe('+12025550199');
    expect(normalizePhone('(202) 555-0199')).toBe('+12025550199');
    expect(normalizePhone('202-555-0199')).toBe('+12025550199');
    expect(normalizePhone(' 202 555 0199 ')).toBe('+12025550199');
  });

  it('should normalize 11 digit phones starting with 1', () => {
    expect(normalizePhone('+1 202-555-0199')).toBe('+12025550199');
    expect(normalizePhone('12025550199')).toBe('+12025550199');
  });

  it('should return empty string if null or undefined', () => {
    expect(normalizePhone(null as unknown as string)).toBe('');
    expect(normalizePhone(undefined as unknown as string)).toBe('');
    expect(normalizePhone('')).toBe('');
  });

  it('should fallback for unexpected formats by keeping digits and adding +', () => {
    expect(normalizePhone('123')).toBe('+123'); // fallback
    expect(normalizePhone('2 202 555 0199')).toBe('+22025550199'); // 11 digits not starting with 1
  });
});

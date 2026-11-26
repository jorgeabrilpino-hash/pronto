import { describe, expect, it } from 'vitest';
import { formatMoney } from './format';

describe('formatMoney', () => {
  it('always shows exactly 2 decimals with a thin space for thousands', () => {
    expect(formatMoney('985')).toBe('985,00');
    expect(formatMoney('985.5')).toBe('985,50');
    expect(formatMoney('3500')).toBe('3\u202f500,00');
    expect(formatMoney(35_000_000_000n)).toBe('3\u202f500,00');
  });

  it('cuts extra decimals instead of rounding a balance up, without Number', () => {
    expect(formatMoney('0.9999999')).toBe('0,99');
    expect(formatMoney('9007199254740993.1234567')).toBe(
      '9\u202f007\u202f199\u202f254\u202f740\u202f993,12',
    );
  });
});

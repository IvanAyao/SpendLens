import { allocateProportionally, formatMoney, multiply, parseMoney, sum, toDecimalString } from '../money';

describe('money (criterion 27: no floating-point errors)', () => {
  it('parses decimal strings without floats', () => {
    expect(parseMoney('0.1')).toBe(10);
    expect(parseMoney('0.2')).toBe(20);
    expect((parseMoney('0.1') ?? 0) + (parseMoney('0.2') ?? 0)).toBe(30);
    expect(parseMoney('1,234.56')).toBe(123456);
    expect(parseMoney('₱ 99')).toBe(9900);
    expect(parseMoney('1.234')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('500', 'JPY')).toBe(500);
  });

  it('formats minor units', () => {
    expect(formatMoney(123456)).toBe('₱1,234.56');
    expect(formatMoney(-5000)).toBe('−₱50.00');
    expect(formatMoney(100000, 'PHP', { compact: true })).toBe('₱1,000');
    expect(toDecimalString(5)).toBe('0.05');
  });

  it('rejects non-integer amounts', () => {
    expect(() => sum([1.5])).toThrow();
    expect(() => multiply(100, 1.5)).toThrow();
  });

  it('allocates proportionally and always sums exactly', () => {
    const parts = allocateProportionally(100000, [70000, 20000, 10000]);
    expect(parts).toEqual([70000, 20000, 10000]);
    const odd = allocateProportionally(1000, [1, 1, 1]);
    expect(odd.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(odd).toEqual([334, 333, 333]);
    for (let total = 1; total < 500; total += 37) {
      const p = allocateProportionally(total, [3, 7, 11, 13]);
      expect(p.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
});

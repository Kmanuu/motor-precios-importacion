import { describe, expect, it } from 'vitest';
import { allocate, toCents, toEur } from './money';

describe('toCents', () => {
  it('redondea half-up sin caer en el ruido de coma flotante', () => {
    expect(toCents(1.005)).toBe(101);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(30.605)).toBe(3061);
    expect(toCents(0)).toBe(0);
  });

  it('rechaza importes no finitos', () => {
    expect(() => toCents(Number.NaN)).toThrow(RangeError);
    expect(() => toCents(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('convierte de vuelta a euros', () => {
    expect(toEur(19560)).toBe(195.6);
  });
});

describe('allocate', () => {
  it('reparte por el mayor resto y la suma cuadra', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    const parts = allocate(19560, [6.8, 5.5, 4.9, 1.5]);
    expect(parts).toEqual([7113, 5753, 5125, 1569]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(19560);
  });

  it('admite pesos a 0 y listas vacías', () => {
    expect(allocate(500, [0, 1])).toEqual([0, 500]);
    expect(allocate(500, [])).toEqual([]);
  });

  it('rechaza totales y pesos no válidos', () => {
    expect(() => allocate(10.5, [1])).toThrow(RangeError);
    expect(() => allocate(-1, [1])).toThrow(RangeError);
    expect(() => allocate(10, [0, 0])).toThrow(RangeError);
    expect(() => allocate(10, [1, -1])).toThrow(RangeError);
  });
});

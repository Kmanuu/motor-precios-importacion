import { describe, expect, it } from 'vitest';
import { lookPrice, outfitPackPrice } from './look';

const outfit = { discountPct: 10, packPriceCents: null, productIds: [1, 2, 3] };
const p = (productId: number, priceCents: number) => ({ productId, priceCents, costCents: 1500 });

describe('lookPrice (regla del precio de look)', () => {
  it('con el look entero, el precio del pack', () => {
    const r = lookPrice(outfit, [p(1, 3900), p(2, 2200), p(3, 4900)], 2.5);
    expect(r).toEqual({ applies: true, sumCents: 11000, packPriceCents: outfitPackPrice([p(1, 3900), p(2, 2200), p(3, 4900)], 10, null, 2.5).packPriceCents });
    expect(r.packPriceCents).toBeLessThan(11000);
  });

  it('«Ya la tengo»: con dos piezas se recalcula con esas dos', () => {
    const r = lookPrice(outfit, [p(1, 3900), p(3, 4900)], 2.5);
    expect(r.applies).toBe(true);
    expect(r.sumCents).toBe(8800);
    expect(r.packPriceCents).toBe(outfitPackPrice([p(1, 3900), p(3, 4900)], 10, null, 2.5).packPriceCents);
  });

  it('con una sola pieza, o repetida, o de fuera del outfit, no hay precio de look', () => {
    expect(lookPrice(outfit, [p(1, 3900)], 2.5)).toEqual({ applies: false, sumCents: 3900, packPriceCents: 3900 });
    expect(lookPrice(outfit, [p(1, 3900), p(1, 3900)], 2.5).applies).toBe(false);
    expect(lookPrice(outfit, [p(1, 3900), p(9, 2000)], 2.5).applies).toBe(false);
  });

  it('el precio fijado a mano solo vale para el look entero y nunca pasa de la suma', () => {
    const fixed = { ...outfit, packPriceCents: 9000 };
    expect(lookPrice(fixed, [p(1, 3900), p(2, 2200), p(3, 4900)], 2.5).packPriceCents).toBe(9000);
    expect(lookPrice(fixed, [p(1, 3900), p(3, 4900)], 2.5).packPriceCents).not.toBe(9000);
    expect(lookPrice({ ...outfit, packPriceCents: 20000 }, [p(1, 3900), p(2, 2200), p(3, 4900)], 2.5).packPriceCents).toBe(11000);
  });
});

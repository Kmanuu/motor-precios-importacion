import { describe, expect, it } from 'vitest';
import {
  chargeableKg,
  freightAmount,
  girthCm,
  parseRateCard,
  quoteBoxes,
  roundUpToStep,
  volumetricKg,
} from './ratecard';
import { rateCardDDP } from './__fixtures__/mvp';

describe('RateCardSchema', () => {
  it('aplica los valores por defecto: DDP, divisor 6000, escalón 0,5 kg, sin seguro', () => {
    const rc = parseRateCard({
      lineId: 'X',
      pricing: { type: 'first_additional', firstKg: 0.5, firstPrice: 18, stepKg: 0.5, stepPrice: 4.8 },
    });
    expect(rc.taxHandling).toBe('DDP');
    expect(rc.volumetricDivisor).toBe(6000);
    expect(rc.billingStepKg).toBe(0.5);
    expect(rc.insurancePct).toBe(0);
  });

  it('acepta divisor 5000', () => {
    const rc = parseRateCard({ ...rateCardDDP, volumetricDivisor: 5000 });
    expect(rc.volumetricDivisor).toBe(5000);
  });

  it('confirmedAt: vacío = tarifa provisional; con fecha AAAA-MM-DD, confirmada', () => {
    expect(parseRateCard(rateCardDDP).confirmedAt).toBeUndefined();
    expect(parseRateCard({ ...rateCardDDP, confirmedAt: '2026-10-15' }).confirmedAt).toBe('2026-10-15');
    expect(() => parseRateCard({ ...rateCardDDP, confirmedAt: 'sí' })).toThrow();
  });

  it('rechaza divisores, seguros y tramos no válidos', () => {
    expect(() => parseRateCard({ ...rateCardDDP, volumetricDivisor: 0 })).toThrow();
    expect(() => parseRateCard({ ...rateCardDDP, volumetricDivisor: 5000.5 })).toThrow();
    expect(() => parseRateCard({ ...rateCardDDP, insurancePct: 150 })).toThrow();
    expect(() =>
      parseRateCard({
        ...rateCardDDP,
        pricing: { type: 'first_additional', firstKg: 0, firstPrice: 18, stepKg: 0.5, stepPrice: 4.8 },
      }),
    ).toThrow();
  });
});

describe('peso facturable', () => {
  it('redondea al escalón hacia arriba sin errores de coma flotante', () => {
    expect(roundUpToStep(18.9, 0.5)).toBe(19);
    expect(roundUpToStep(19, 0.5)).toBe(19);
    expect(roundUpToStep(0.51, 0.5)).toBe(1);
    expect(roundUpToStep(18.95, 0.1)).toBe(19);
  });

  it('el divisor cambia el peso volumétrico: 60×45×42 cm', () => {
    const box = { l: 60, w: 45, h: 42 };
    expect(volumetricKg(box, 6000)).toBeCloseTo(18.9, 10);
    expect(volumetricKg(box, 5000)).toBeCloseTo(22.68, 10);
  });

  it('factura el mayor entre real y volumétrico', () => {
    const box = { l: 60, w: 45, h: 42 };
    expect(chargeableKg(box, 17.28, rateCardDDP)).toBe(19); // manda el volumen
    expect(chargeableKg(box, 25.2, rateCardDDP)).toBe(25.5); // manda el peso real
    expect(chargeableKg(box, 17.28, { ...rateCardDDP, volumetricDivisor: 5000 })).toBe(23);
  });
});

describe('tarifa first_additional', () => {
  it('cobra el tramo base hasta firstKg y un tramo más por cada escalón', () => {
    expect(freightAmount(0.5, rateCardDDP)).toBe(18);
    expect(freightAmount(1, rateCardDDP)).toBeCloseTo(22.8, 10);
    expect(freightAmount(19, rateCardDDP)).toBeCloseTo(195.6, 10); // 18 + 37 × 4,80
  });

  it('también admite per_kg', () => {
    const rc = parseRateCard({ lineId: 'G', pricing: { type: 'per_kg', fixed: 10, perKg: 3.5 } });
    expect(freightAmount(20, rc)).toBeCloseTo(80, 10);
  });
});

describe('quoteBoxes', () => {
  it('cotiza una caja con el peso total', () => {
    const q = quoteBoxes([{ l: 60, w: 45, h: 42 }], 17.28, rateCardDDP);
    expect(q.chargeableKg).toBe(19);
    expect(q.freightCents).toBe(19560);
  });

  it('usa el peso medido de cada caja y reparte el resto entre las no medidas', () => {
    const q = quoteBoxes(
      [
        { l: 40, w: 30, h: 20, realKg: 12 }, // medida: 12 kg reales, 4 kg volumétricos
        { l: 40, w: 30, h: 20 }, // sin medir: 20 − 12 = 8 kg
      ],
      20,
      rateCardDDP,
    );
    expect(q.boxes.map((b) => b.chargeableKg)).toEqual([12, 8]);
    expect(q.freightCents).toBe(toCentsSum(freightAmount(12, rateCardDDP), freightAmount(8, rateCardDDP)));
  });

  it('exige al menos una caja', () => {
    expect(() => quoteBoxes([], 5, rateCardDDP)).toThrow(RangeError);
  });
});

function toCentsSum(...eur: number[]): number {
  return eur.reduce((a, e) => a + Math.round(e * 100), 0);
}

describe('tarjetas en dólares, peso mínimo, peso máximo y perímetro', () => {
  // Línea por kg en USD con los límites del agente (18,63 $/kg, divisor 7000, 11–25 kg, perímetro < 300 cm).
  const usdCard = parseRateCard({
    lineId: 'USD-KG',
    taxHandling: 'DAP',
    volumetricDivisor: 7000,
    billingStepKg: 0.5,
    pricing: { type: 'per_kg', fixed: 0, perKg: 18.63 },
    currency: 'USD',
    minChargeableKg: 11,
    maxKgPerBox: 25,
    maxGirthCm: 300,
  });

  it('sin moneda ni límites, la tarjeta va en euros y sin mínimo', () => {
    expect(rateCardDDP.currency).toBe('EUR');
    expect(rateCardDDP.minChargeableKg ?? null).toBeNull();
    const q = quoteBoxes([{ l: 60, w: 45, h: 42 }], 17.28, rateCardDDP);
    expect(q.currency).toBe('EUR');
    expect(q.freightCardCents).toBe(q.freightCents);
    expect(q.boxes[0].warnings).toEqual([]);
    expect(q.boxes[0].minApplied).toBe(false);
  });

  it('caja de referencia 60×40×40 y 11,4 kg: manda el volumen (13,71 kg → 14 kg), 260,82 $ = 230,00 € a 1,134', () => {
    const q = quoteBoxes([{ l: 60, w: 40, h: 40 }], 11.4, usdCard, { usdPerEur: 1.134 });
    expect(q.boxes[0].volumetricKg).toBeCloseTo(13.714, 3);
    expect(q.chargeableKg).toBe(14);
    expect(q.currency).toBe('USD');
    expect(q.freightCardCents).toBe(26082);
    expect(q.freightCents).toBe(23000);
    expect(q.boxes[0].girthCm).toBe(220);
    expect(q.boxes[0].warnings).toEqual([]);
  });

  it('comprimida 60×40×30: manda el peso real (11,4 → 11,5 kg), 214,25 $ = 188,93 €', () => {
    const q = quoteBoxes([{ l: 60, w: 40, h: 30 }], 11.4, usdCard, { usdPerEur: 1.134 });
    expect(q.chargeableKg).toBe(11.5);
    expect(q.freightCardCents).toBe(21425);
    expect(q.freightCents).toBe(18893);
  });

  it('por debajo del mínimo se cobran 11 kg y se marca', () => {
    const q = quoteBoxes([{ l: 40, w: 30, h: 20 }], 4, usdCard, { usdPerEur: 1.134 });
    expect(q.chargeableKg).toBe(11);
    expect(q.boxes[0].minApplied).toBe(true);
    expect(q.freightCardCents).toBe(20493); // 11 × 18,63
  });

  it('avisa si la caja pasa de 25 kg, por peso real o por volumen', () => {
    const real = quoteBoxes([{ l: 60, w: 40, h: 40 }], 26, usdCard, { usdPerEur: 1.134 });
    expect(real.boxes[0].warnings).toEqual([{ kind: 'maxKg', limitKg: 25, kg: 26 }]);
    const vol = quoteBoxes([{ l: 80, w: 60, h: 40 }], 10, usdCard, { usdPerEur: 1.134 }); // 27,43 kg volumétrico
    expect(vol.boxes[0].warnings.map((w) => w.kind)).toEqual(['maxKg']);
  });

  it('perímetro = lado mayor + 2 × (los otros dos), sin importar el orden; avisa desde 300 cm', () => {
    expect(girthCm({ l: 40, w: 60, h: 40 })).toBe(220);
    expect(girthCm({ l: 50, w: 100, h: 50 })).toBe(300);
    const q = quoteBoxes([{ l: 50, w: 100, h: 50 }], 12, usdCard, { usdPerEur: 1.134 });
    expect(q.boxes[0].warnings).toContainEqual({ kind: 'girth', limitCm: 300, girthCm: 300 });
    const ok = quoteBoxes([{ l: 50, w: 99, h: 50 }], 12, usdCard, { usdPerEur: 1.134 });
    expect(ok.boxes[0].warnings.some((w) => w.kind === 'girth')).toBe(false);
  });

  it('una tarjeta en dólares sin cambio da error', () => {
    expect(() => quoteBoxes([{ l: 60, w: 40, h: 40 }], 11.4, usdCard)).toThrow(RangeError);
  });

  it('rechaza monedas que no sean EUR o USD', () => {
    expect(() => parseRateCard({ ...rateCardDDP, currency: 'CNY' })).toThrow();
  });
});

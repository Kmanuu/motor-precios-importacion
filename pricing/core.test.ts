import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LADDER,
  ladderRound,
  landedCosts,
  marginAt,
  packPrice,
  parsePricingConfig,
  priceForMargin,
  suggestPrice,
  viability,
} from './core';
import { parseRateCard } from './ratecard';
import { boxes, cfg, lines, rateCardDDP, TARE_KG_PER_BOX } from './__fixtures__/mvp';

// Cifras esperadas calculadas con una implementación de referencia independiente.
const run = (rc = rateCardDDP, c = cfg) => landedCosts({ lines, boxes, tareKgPerBox: TARE_KG_PER_BOX }, rc, c);
const unit = (res: ReturnType<typeof run>, key: string) => {
  const u = res.units.find((x) => x.key === key);
  if (!u) throw new Error(`No existe la línea ${key}`);
  return u;
};

describe('landedCosts · DDP (todo incluido)', () => {
  const res = run();

  it('cotiza el envío por peso facturable', () => {
    expect(res.quote.chargeableKg).toBe(19);
    expect(res.quote.freightCents).toBe(19560);
  });

  it('el flete repartido entre líneas cuadra al céntimo con el total', () => {
    const lineFreight = res.units.map((u) => u.lineFreightCents);
    expect(lineFreight).toEqual([7113, 5753, 5125, 1569]);
    expect(lineFreight.reduce((a, b) => a + b, 0)).toBe(res.quote.freightCents);
  });

  it('desglosa la sudadera: mercancía + pago + flete + seguro + operativos', () => {
    expect(unit(res, 'SUD')).toMatchObject({
      goodsCents: 1178,
      payFeeCents: 35,
      freightCents: 711,
      insuranceCents: 34,
      opsCents: 119,
      dutyCents: 0,
      vatCents: 0,
      landedCents: 2077,
    });
  });

  it('calcula el coste aterrizado de cada línea', () => {
    expect(res.units.map((u) => [u.key, u.landedCents])).toEqual([
      ['SUD', 2077],
      ['CAM', 971],
      ['VAQ', 2473],
      ['GOR', 898],
    ]);
  });

  it('el coste aterrizado es la suma exacta de sus partes', () => {
    for (const u of res.units) {
      const sum =
        u.goodsCents + u.payFeeCents + u.freightCents + u.insuranceCents + u.opsCents + u.dutyCents + u.vatCents;
      expect(u.landedCents).toBe(sum);
    }
  });

  it('la gorra paga su volumen, no su peso', () => {
    // 120 g reales pero 375 g facturables apilada: su flete es ~3× el de un reparto por peso real
    const gor = unit(res, 'GOR');
    const byRealWeight = (19560 * 0.12) / (10 * 0.68 + 20 * 0.24 + 6 * 0.7 + 4 * 0.12) / 100;
    expect(gor.freightCents).toBe(392);
    expect(gor.freightCents / 100).toBeGreaterThan(byRealWeight * 2.5);
  });

  it('con DDP ignora arancel e IVA aunque estén configurados', () => {
    const withTaxes = parsePricingConfig({ ...cfg, dutyRate: 0.12, vatRe: 0.262 });
    const r = landedCosts(
      { lines: lines.map((l) => ({ ...l, dutyRate: 0.12 })), boxes, tareKgPerBox: TARE_KG_PER_BOX },
      rateCardDDP,
      withTaxes,
    );
    expect(r.units.every((u) => u.dutyCents === 0 && u.vatCents === 0)).toBe(true);
    expect(unit(r, 'SUD').landedCents).toBe(2077);
  });
});

describe('landedCosts · divisor 5000', () => {
  it('encarece el flete y el coste de lo voluminoso', () => {
    const res = run(parseRateCard({ ...rateCardDDP, volumetricDivisor: 5000 }));
    expect(res.quote.chargeableKg).toBe(23);
    expect(res.quote.freightCents).toBe(23400);
    expect(res.units.map((u) => u.landedCents)).toEqual([2121, 1049, 2707, 1006]);
  });
});

describe('landedCosts · DAP (preparado para cuando se liquiden impuestos aparte)', () => {
  it('aplica arancel sobre el valor en aduana e IVA sobre (valor + arancel)', () => {
    const dapCfg = parsePricingConfig({ ...cfg, dutyRate: 0.12, vatRe: 0.262 });
    const res = run(parseRateCard({ ...rateCardDDP, taxHandling: 'DAP' }), dapCfg);
    expect(unit(res, 'SUD')).toMatchObject({ dutyCents: 227, vatCents: 556, landedCents: 2860 });
    expect(res.units.map((u) => u.landedCents)).toEqual([2860, 1323, 3410, 1226]);
  });
});

describe('landedCosts · entradas no válidas', () => {
  it('rechaza envíos sin líneas o con claves repetidas', () => {
    expect(() => landedCosts({ lines: [], boxes }, rateCardDDP, cfg)).toThrow(RangeError);
    expect(() => landedCosts({ lines: [lines[0], lines[0]], boxes }, rateCardDDP, cfg)).toThrow(RangeError);
  });
});

describe('PVP por margen directo', () => {
  it('PVP = (coste + coste de venta) / (1 − margen)', () => {
    expect(priceForMargin(2077, 0.4, 250)).toBeCloseTo(38.7833333, 6);
    expect(priceForMargin(2077, 0.5, 250)).toBeCloseTo(46.54, 6);
  });

  it('lleva el precio al peldaño igual o superior de la escalera', () => {
    const s40 = suggestPrice(2077, { margin: 0.4, cfg });
    expect(s40.priceCents).toBe(3900);
    expect(s40.marginAtPrice).toBeCloseTo(0.4033333, 6);
    const s50 = suggestPrice(2077, { margin: 0.5, cfg });
    expect(s50.priceCents).toBe(4900);
  });

  it('el margen real al precio sugerido nunca baja del pedido', () => {
    const res = run();
    for (const u of res.units) {
      for (const m of [0.3, 0.4, 0.5]) {
        expect(suggestPrice(u.landedCents, { margin: m, cfg }).marginAtPrice).toBeGreaterThanOrEqual(m);
      }
    }
  });

  it('respeta una escalera configurada y los modos de redondeo', () => {
    const ladder = [10, 20, 30];
    expect(ladderRound(21, ladder, 'up')).toBe(30);
    expect(ladderRound(21, ladder, 'down')).toBe(20);
    expect(ladderRound(24, ladder, 'nearest')).toBe(20);
    expect(ladderRound(26, ladder, 'nearest')).toBe(30);
    expect(ladderRound(31.2, ladder, 'up')).toBe(32); // fuera de la escalera: entero superior
    expect(suggestPrice(2077, { margin: 0.4, cfg: { saleCostEur: 2.5, ladder: [35, 45] } }).priceCents).toBe(4500);
  });

  it('la escalera por defecto sube de 5 en 5 a partir de 100 €', () => {
    expect(DEFAULT_LADDER.slice(0, 4)).toEqual([9, 12, 15, 19]);
    expect(DEFAULT_LADDER).toContain(105);
    expect(DEFAULT_LADDER).toContain(399);
  });

  it('rechaza márgenes imposibles y precios a 0', () => {
    expect(() => priceForMargin(1000, 1, 0)).toThrow(RangeError);
    expect(() => priceForMargin(1000, -0.1, 0)).toThrow(RangeError);
    expect(() => marginAt(0, 1000, 0)).toThrow(RangeError);
  });

  it('rechaza una escalera desordenada', () => {
    expect(() => parsePricingConfig({ fx: { rate: 1 }, ladder: [20, 10] })).toThrow();
    // Fecha del cambio ¥/€: opcional (supuesto de ejemplo), pero con formato AAAA-MM-DD si se pone.
    expect(parsePricingConfig({ fx: { rate: 7.8, asOf: '2026-10-15' } }).fx.asOf).toBe('2026-10-15');
    expect(() => parsePricingConfig({ fx: { rate: 7.8, asOf: '15/10/2026' } })).toThrow();
  });
});

describe('semáforo de viabilidad', () => {
  it('VERDE, ÁMBAR y ROJO según el mercado', () => {
    const opts = { minMargin: 0.35, targetMargin: 0.5, saleCostEur: 2.5 };
    expect(viability(2077, 49, opts).light).toBe('GREEN');
    expect(viability(2077, 35, opts).light).toBe('RED');
    expect(viability(971, 25, { ...opts, targetMargin: 0.55 }).light).toBe('AMBER');
    expect(viability(898, 19, { ...opts, minMargin: 0.4, targetMargin: 0.6 }).light).toBe('RED');
  });
});

describe('precio de outfit (pack)', () => {
  const items = [
    { priceCents: 3900, costCents: 2077 }, // sudadera
    { priceCents: 2200, costCents: 971 }, // camiseta
    { priceCents: 4900, costCents: 2473 }, // vaquero
  ];

  it('aplica el descuento y baja al peldaño inferior', () => {
    const p = packPrice(items, { discount: 0.1, minMargin: 0.3, cfg });
    expect(p).toMatchObject({ sumCents: 11000, priceCents: 9900, savingCents: 1100, limitedByFloor: false });
    expect(p.marginAtPrice).toBeCloseTo(0.4170707, 6);
  });

  it('«ya la tengo»: se recalcula sin la pieza', () => {
    const p = packPrice([items[0], items[2]], { discount: 0.1, minMargin: 0.3, cfg });
    expect(p).toMatchObject({ sumCents: 8800, priceCents: 7900, savingCents: 900 });
  });

  it('el suelo de margen limita un descuento excesivo', () => {
    const p = packPrice(items, { discount: 0.4, minMargin: 0.3, cfg });
    expect(p).toMatchObject({ priceCents: 8500, limitedByFloor: true });
    expect(p.marginAtPrice).toBeGreaterThanOrEqual(0.3);
  });

  it('necesita al menos dos piezas y un descuento válido', () => {
    expect(() => packPrice([items[0]], { discount: 0.1, minMargin: 0.3, cfg })).toThrow(RangeError);
    expect(() => packPrice(items, { discount: 1, minMargin: 0.3, cfg })).toThrow(RangeError);
  });
});

describe('landedCosts con una tarjeta en dólares', () => {
  it('el cambio por defecto es el del 30/9/2026 (1 € = 1,134 $)', () => {
    expect(cfg.usdFx).toEqual({ perEur: 1.134, asOf: '2026-09-30' });
  });

  it('pasa el flete a euros con el cambio de Ajustes y lo reparte en euros', () => {
    const usd = parseRateCard({ ...rateCardDDP, currency: 'USD' });
    const eur = run();
    const res = run(usd, parsePricingConfig({ ...cfg, usdFx: { perEur: 1.2, asOf: '2026-01-01' } }));
    expect(res.quote.freightCardCents).toBe(eur.quote.freightCents); // mismos números, ahora en $
    expect(res.quote.freightCents).toBe(Math.round(eur.quote.freightCents / 1.2));
    expect(res.units.reduce((a, u) => a + u.lineFreightCents, 0)).toBe(res.quote.freightCents);
  });
});

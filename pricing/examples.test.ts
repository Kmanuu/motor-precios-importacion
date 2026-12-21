import { describe, expect, it } from 'vitest';
import { landedCosts, parsePricingConfig } from './core';
import { estimateUnitCost, EXAMPLE_ASSUMPTIONS, EXAMPLE_RATE_CARD, importTaxesFor, UPS_AGENT_RATE_CARD, UPS_REFERENCE_BOX } from './examples';

describe('importTaxesFor: interruptor «Incluir aduana e IVA (estimado)»', () => {
  it('encendido y sin nada en Ajustes: 12 % de arancel y 21 % de IVA', () => {
    expect(importTaxesFor({ dutyRate: 0, vatRe: 0 }, true)).toEqual({ dutyRate: 0.12, vatRe: 0.21 });
  });
  it('encendido con arancel o IVA configurados en Ajustes: manda Ajustes', () => {
    expect(importTaxesFor({ dutyRate: 0.12, vatRe: 0.262 }, true)).toEqual({ dutyRate: 0.12, vatRe: 0.262 });
  });
  it('apagado: nada', () => {
    expect(importTaxesFor({ dutyRate: 0.12, vatRe: 0.262 }, false)).toEqual({ dutyRate: 0, vatRe: 0 });
  });

  it('con la tarjeta de UPS, arancel sobre valor + envío + seguro e IVA sobre eso más el arancel', () => {
    const lines = [{ key: 'P', qty: 20, unitPriceOrig: 76.6, weightKg: 0.52, volCm3: 33 * 26 * 5 }]; // 10 € al cambio oficial
    const base = parsePricingConfig({ ...EXAMPLE_ASSUMPTIONS, saleCostEur: 2.5 });
    const cfg = parsePricingConfig({ ...base, ...importTaxesFor(base, true) });
    const u = landedCosts({ lines, boxes: [UPS_REFERENCE_BOX] }, UPS_AGENT_RATE_CARD, cfg).units[0];
    // Valor 10,00 € + flete 11,50 € (230,00 € / 20) + seguro 0 = 21,50 € en aduana.
    expect(u.freightCents).toBe(1150);
    expect(u.dutyCents).toBe(258); // 12 % de 21,50
    expect(u.vatCents).toBe(506); // 21 % de (21,50 + 2,58)
    const off = landedCosts({ lines, boxes: [UPS_REFERENCE_BOX] }, UPS_AGENT_RATE_CARD, base).units[0];
    expect(u.landedCents - off.landedCents).toBe(258 + 506);
  });
});

describe('estimateUnitCost: coste estimado para la carga masiva', () => {
  const opts = { card: UPS_AGENT_RATE_CARD, assumptions: EXAMPLE_ASSUMPTIONS, saleCostEur: 2.5 };

  it('no es solo el precio al cambio: suma flete, operativos y aduana e IVA estimados', () => {
    const cost = estimateUnitCost(60, opts); // 60 ¥ = 7,83 € al cambio
    const lines = [{ key: 'P', qty: 20, unitPriceOrig: 60, weightKg: 0.52, volCm3: 33 * 26 * 5 }];
    const cfg = parsePricingConfig({ ...EXAMPLE_ASSUMPTIONS, ...importTaxesFor(EXAMPLE_ASSUMPTIONS, true), saleCostEur: 2.5 });
    expect(cost).toBe(landedCosts({ lines, boxes: [UPS_REFERENCE_BOX] }, UPS_AGENT_RATE_CARD, cfg).units[0].landedCents);
    expect(cost).toBeGreaterThan(783 + 1150); // mercancía + su parte del flete (11,50 €)
  });

  it('con una línea DDP no suma aduana ni IVA aparte', () => {
    const ddp = estimateUnitCost(60, { ...opts, card: EXAMPLE_RATE_CARD });
    const lines = [{ key: 'P', qty: 20, unitPriceOrig: 60, weightKg: 0.52, volCm3: 33 * 26 * 5 }];
    const cfg = parsePricingConfig({ ...EXAMPLE_ASSUMPTIONS, saleCostEur: 2.5 });
    expect(ddp).toBe(landedCosts({ lines, boxes: [UPS_REFERENCE_BOX] }, EXAMPLE_RATE_CARD, cfg).units[0].landedCents);
  });

  it('más caro en origen, más caro puesto aquí', () => {
    expect(estimateUnitCost(120, opts)).toBeGreaterThan(estimateUnitCost(60, opts));
  });
});

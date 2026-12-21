import { z } from 'zod';
import { landedCosts, parsePricingConfig, PricingConfigSchema } from './core';
import type { Cents } from './money';
import { parseRateCard, type RateCard } from './ratecard';

/**
 * Supuestos del motor que se guardan en Ajustes. El coste de venta no va aquí: es el
 * `saleCostEur` de Ajustes, el mismo que usan el alta, el precio de look y la reserva.
 */
export const PricingAssumptionsSchema = PricingConfigSchema.omit({ saleCostEur: true, ladder: true });
export type PricingAssumptionsInput = z.input<typeof PricingAssumptionsSchema>;
export type PricingAssumptions = z.output<typeof PricingAssumptionsSchema>;

/** Anexo A.3 de la SPEC: supuestos del ejemplo del §5.6 (hipótesis, no una cotización real). */
export const EXAMPLE_ASSUMPTIONS: PricingAssumptions = PricingAssumptionsSchema.parse({
  fx: { rate: 7.66, spread: 0.025 }, // ¥ por 1 €; diferencial de tu medio de pago
  payFee: 0.03, // recargo de pago sobre la mercancía
  ops: { perUnitEur: 0.6, pctOfGoods: 0.05 }, // envío interno + QC + etiqueta; comisión del agente
  dutyRate: 0,
  vatRe: 0,
});

/** Anexo A.3: coste de venta del ejemplo (embalaje + entrega en mano + reserva de devoluciones). */
export const EXAMPLE_SALE_COST_EUR = 2.5;

/** Anexo A.3: línea DDP de ejemplo. Sustitúyela por la de tu agente real con sus pruebas de oro. */
export const EXAMPLE_RATE_CARD: RateCard = parseRateCard({
  lineId: 'EJ-DDP',
  taxHandling: 'DDP',
  volumetricDivisor: 6000,
  billingStepKg: 0.5,
  pricing: { type: 'first_additional', firstKg: 0.5, firstPrice: 18, stepKg: 0.5, stepPrice: 4.8 },
  insurancePct: 3,
});

/** Envío del §5.6 tal como se teclea en el simulador: medidas de la prenda embalada en cm. */
export const EXAMPLE_SHIPMENT = {
  lines: [
    { name: 'Sudadera', qty: 10, unitPriceOrig: 88, weightKg: 0.68, l: 32, w: 26, h: 4 }, // comprimida
    { name: 'Camiseta', qty: 20, unitPriceOrig: 42, weightKg: 0.24, l: 30, w: 22, h: 2.5 },
    { name: 'Vaquero', qty: 6, unitPriceOrig: 105, weightKg: 0.7, l: 35, w: 28, h: 5 },
    { name: 'Gorra', qty: 4, unitPriceOrig: 30, weightKg: 0.12, l: 25, w: 20, h: 4.5 }, // apiladas
  ],
  boxes: [{ l: 60, w: 45, h: 42 }],
  tareKgPerBox: 1,
};

/**
 * PROVISIONAL hasta el envío de prueba (docs/notas/memoria/Negocio.md, «Logística»): agente con UPS
 * a España, 18,63 $ por kg facturable sin recargos, divisor 7000, de 11 a 25 kg por paquete y
 * perímetro menor de 300 cm. Supuestos nuestros: escalón de 0,5 kg y DAP (no sabemos si incluye
 * aduana e IVA; el simulador los estima). Es la tarjeta por defecto del simulador.
 */
export const UPS_AGENT_RATE_CARD: RateCard = parseRateCard({
  lineId: 'UPS agente (provisional)',
  taxHandling: 'DAP',
  volumetricDivisor: 7000,
  billingStepKg: 0.5,
  pricing: { type: 'per_kg', fixed: 0, perKg: 18.63 },
  currency: 'USD',
  minChargeableKg: 11,
  maxKgPerBox: 25,
  maxGirthCm: 300,
});

/** Pedido mixto de referencia (20 prendas de 33×26×5 cm y 0,52 kg; caja de 60×40×40 y 11,4 kg). */
export const UPS_REFERENCE_BOX = { l: 60, w: 40, h: 40, realKg: 11.4 };
export const UPS_REFERENCE_BOX_COMPRESSED = { l: 60, w: 40, h: 30, realKg: 11.4 };

/**
 * PROVISIONAL: estimación de aduana e IVA para líneas DAP mientras no sepamos si el agente los
 * incluye. 12 % de arancel sobre (valor + envío + seguro) y 21 % de IVA sobre eso más el arancel.
 */
export const ESTIMATED_IMPORT_TAXES = { dutyRate: 0.12, vatRe: 0.21 } as const;

/**
 * Arancel e IVA que usa el simulador. Apagado: 0 (el agente los incluye). Encendido: los de Ajustes
 * si están configurados (p. ej. recargo de equivalencia) y, si no, la estimación.
 */
export function importTaxesFor(cfg: { dutyRate: number; vatRe: number }, include: boolean): { dutyRate: number; vatRe: number } {
  if (!include) return { dutyRate: 0, vatRe: 0 };
  if (cfg.dutyRate > 0 || cfg.vatRe > 0) return { dutyRate: cfg.dutyRate, vatRe: cfg.vatRe };
  return { ...ESTIMATED_IMPORT_TAXES };
}

/**
 * Pedido de referencia para estimar el coste de una prenda suelta cuando aún no hay envío real:
 * 20 prendas medias (33×26×5 cm y 0,52 kg) en la caja de 60×40×40 y 11,4 kg del estudio de envíos.
 */
export const REFERENCE_ORDER = { qty: 20, weightKg: 0.52, volCm3: 33 * 26 * 5, box: UPS_REFERENCE_BOX } as const;

/**
 * Coste estimado de una prenda puesta aquí (céntimos) a partir de su precio en origen: mercancía,
 * pago, su parte del flete en el pedido de referencia, seguro, operativos y, en líneas DAP, aduana e
 * IVA estimados. Es una estimación para poner precio rápido a muchas prendas (carga masiva); para
 * decidir una compra, el simulador con el envío real.
 */
export function estimateUnitCost(
  priceOrig: number,
  opts: { card: RateCard; assumptions: PricingAssumptions; saleCostEur: number },
): Cents {
  const taxes = opts.card.taxHandling === 'DAP' ? importTaxesFor(opts.assumptions, true) : { dutyRate: 0, vatRe: 0 };
  const cfg = parsePricingConfig({ ...opts.assumptions, ...taxes, saleCostEur: opts.saleCostEur });
  const { units } = landedCosts(
    { lines: [{ key: 'prenda', qty: REFERENCE_ORDER.qty, unitPriceOrig: priceOrig, weightKg: REFERENCE_ORDER.weightKg, volCm3: REFERENCE_ORDER.volCm3 }], boxes: [REFERENCE_ORDER.box] },
    opts.card,
    cfg,
  );
  return units[0].landedCents;
}

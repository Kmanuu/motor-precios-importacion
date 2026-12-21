import { z } from 'zod';
import { toCents, type Cents } from './money';

/**
 * Tarjeta de tarifas de una línea de transporte.
 * DDP («todo incluido»): el precio del flete ya incluye aranceles e IVA de importación.
 * Los precios van en la moneda de la tarjeta (EUR o USD); el cambio USD→EUR está en Ajustes.
 */

export const CURRENCIES = ['EUR', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Tramo base + precio por cada tramo adicional (la estructura habitual de los agentes). */
export const FirstAdditionalPricingSchema = z.object({
  type: z.literal('first_additional'),
  firstKg: z.number().positive(), // tamaño del tramo base (p. ej. 0,5 kg)
  firstPrice: z.number().nonnegative(), // precio del tramo base, en la moneda de la tarjeta
  stepKg: z.number().positive(), // tamaño de cada tramo adicional
  stepPrice: z.number().nonnegative(), // € por tramo adicional
});

/** Fijo + precio por kg (grupajes, transitarios y agentes), en la moneda de la tarjeta. */
export const PerKgPricingSchema = z.object({
  type: z.literal('per_kg'),
  fixed: z.number().nonnegative(),
  perKg: z.number().nonnegative(),
});

export const RateCardSchema = z.object({
  lineId: z.string().min(1),
  /** DDP: impuestos incluidos en el flete. DAP: se liquidan aparte (dutyRate y vatRe). */
  taxHandling: z.enum(['DDP', 'DAP']).default('DDP'),
  /** Divisor volumétrico de la línea: 5000 o 6000 son los habituales. */
  volumetricDivisor: z.number().int().positive().default(6000),
  /** Escalón de redondeo del peso facturable (0,5 kg, 1 kg…). */
  billingStepKg: z.number().positive().default(0.5),
  pricing: z.discriminatedUnion('type', [FirstAdditionalPricingSchema, PerKgPricingSchema]),
  /** Moneda de los precios de la tarjeta. */
  currency: z.enum(CURRENCIES).default('EUR'),
  /** Peso facturable mínimo por paquete: por debajo, se cobra este. */
  minChargeableKg: z.number().positive().nullish(),
  /** Peso máximo por paquete (el mayor de real y volumétrico): si se pasa, aviso. */
  maxKgPerBox: z.number().positive().nullish(),
  /** Perímetro máximo, largo + 2 × (ancho + alto) con el largo como lado mayor; se exige menor que este. */
  maxGirthCm: z.number().positive().nullish(),
  /** Recargo por seguro, en % del valor declarado de la mercancía (3 = 3 %). */
  insurancePct: z.number().min(0).max(100).default(0),
  /** Fecha (AAAA-MM-DD) en que confirmaste la tarifa con un envío real. Vacía: tarifa provisional. */
  confirmedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD').nullish(),
});

export type RateCardInput = z.input<typeof RateCardSchema>;
export type RateCard = z.output<typeof RateCardSchema>;

export const parseRateCard = (input: unknown): RateCard => RateCardSchema.parse(input);

/** Caja del envío en cm. `realKg` es opcional: si no se pesó, se reparte el peso total. */
export interface Box {
  l: number;
  w: number;
  h: number;
  realKg?: number;
}

/** Límite de la línea que la caja no cumple: la línea puede rechazarla o cobrarla aparte. */
export type BoxWarning =
  | { kind: 'maxKg'; limitKg: number; kg: number }
  | { kind: 'girth'; limitCm: number; girthCm: number };

export interface BoxQuote {
  realKg: number;
  volumetricKg: number;
  chargeableKg: number;
  /** Se cobró el peso mínimo de la línea porque la caja pesaba menos. */
  minApplied: boolean;
  /** Flete en la moneda de la tarjeta. */
  freightCardCents: Cents;
  /** Flete en euros. */
  freightCents: Cents;
  girthCm: number;
  warnings: BoxWarning[];
}

export interface ShipmentQuote {
  currency: Currency;
  boxes: BoxQuote[];
  chargeableKg: number;
  freightCardCents: Cents;
  freightCents: Cents;
}

const EPS = 1e-9;

/** Redondea hacia arriba al escalón (18,9 kg con escalón 0,5 → 19,0 kg). */
export function roundUpToStep(kg: number, stepKg: number): number {
  if (!(kg >= 0) || !(stepKg > 0)) throw new RangeError('Peso o escalón no válidos');
  const steps = Math.ceil(kg / stepKg - EPS);
  return Number((steps * stepKg).toFixed(6));
}

export function volumetricKg(box: Pick<Box, 'l' | 'w' | 'h'>, divisor: number): number {
  if (!(box.l > 0 && box.w > 0 && box.h > 0)) throw new RangeError('Medidas de caja no válidas');
  return (box.l * box.w * box.h) / divisor;
}

/** Peso facturable = máx(real, volumétrico), redondeado al escalón de la línea. */
export function chargeableKg(box: Pick<Box, 'l' | 'w' | 'h'>, realKg: number, rc: RateCard): number {
  return roundUpToStep(Math.max(realKg, volumetricKg(box, rc.volumetricDivisor)), rc.billingStepKg);
}

/** Perímetro de la caja: largo + 2 × (ancho + alto), con el largo como lado mayor. */
export function girthCm(box: Pick<Box, 'l' | 'w' | 'h'>): number {
  const [a, b, c] = [box.l, box.w, box.h].sort((x, y) => y - x);
  return a + 2 * (b + c);
}

/** Precio del flete, en la moneda de la tarjeta, para un peso ya facturable. */
export function freightAmount(billableKg: number, rc: RateCard): number {
  const p = rc.pricing;
  if (p.type === 'per_kg') return p.fixed + p.perKg * billableKg;
  if (billableKg <= p.firstKg + EPS) return p.firstPrice;
  const extraSteps = Math.ceil((billableKg - p.firstKg) / p.stepKg - EPS);
  return p.firstPrice + extraSteps * p.stepPrice;
}

/** Cuántos euros vale 1 unidad de la moneda de la tarjeta. */
function toEurFactor(rc: RateCard, usdPerEur: number | undefined): number {
  if (rc.currency === 'EUR') return 1;
  if (!(usdPerEur && usdPerEur > 0)) throw new RangeError('Falta el cambio USD→EUR para una tarjeta en dólares');
  return 1 / usdPerEur;
}

/**
 * Cotiza un envío de una o varias cajas. Cada caja se factura por separado, con el peso mínimo
 * de la línea si lo tiene, y avisa si pasa del peso máximo o del perímetro.
 * Las cajas sin `realKg` se reparten a partes iguales el peso que no esté medido.
 * `usdPerEur` (dólares por 1 €) solo hace falta si la tarjeta va en dólares.
 */
export function quoteBoxes(
  boxes: readonly Box[],
  totalRealKg: number,
  rc: RateCard,
  opts: { usdPerEur?: number } = {},
): ShipmentQuote {
  if (boxes.length === 0) throw new RangeError('El envío necesita al menos una caja');
  const toEur = toEurFactor(rc, opts.usdPerEur);
  const measuredKg = boxes.reduce((a, b) => a + (b.realKg ?? 0), 0);
  const unmeasured = boxes.filter((b) => b.realKg === undefined).length;
  const shareKg = unmeasured > 0 ? Math.max(totalRealKg - measuredKg, 0) / unmeasured : 0;

  const quotes = boxes.map((b): BoxQuote => {
    const realKg = b.realKg ?? shareKg;
    const volKg = volumetricKg(b, rc.volumetricDivisor);
    const stepped = roundUpToStep(Math.max(realKg, volKg), rc.billingStepKg);
    const minKg = rc.minChargeableKg ?? 0;
    const billKg = Math.max(stepped, minKg);
    const amount = freightAmount(billKg, rc);
    const girth = girthCm(b);

    const warnings: BoxWarning[] = [];
    const heavierKg = Math.max(realKg, volKg);
    if (rc.maxKgPerBox && heavierKg > rc.maxKgPerBox + EPS) warnings.push({ kind: 'maxKg', limitKg: rc.maxKgPerBox, kg: heavierKg });
    if (rc.maxGirthCm && girth >= rc.maxGirthCm - EPS) warnings.push({ kind: 'girth', limitCm: rc.maxGirthCm, girthCm: girth });

    return {
      realKg,
      volumetricKg: volKg,
      chargeableKg: billKg,
      minApplied: stepped < minKg - EPS,
      freightCardCents: toCents(amount),
      freightCents: toCents(amount * toEur),
      girthCm: girth,
      warnings,
    };
  });

  return {
    currency: rc.currency,
    boxes: quotes,
    chargeableKg: Number(quotes.reduce((a, q) => a + q.chargeableKg, 0).toFixed(6)),
    freightCardCents: quotes.reduce((a, q) => a + q.freightCardCents, 0),
    freightCents: quotes.reduce((a, q) => a + q.freightCents, 0),
  };
}

import { z } from 'zod';
import { allocate, toCents, type Cents } from './money';
import { quoteBoxes, type Box, type RateCard, type ShipmentQuote } from './ratecard';

/**
 * Motor de precios · MVP comercio local.
 *
 * Coste aterrizado por unidad =
 *     mercancía (con diferencial de cambio) + recargo de pago
 *   + flete asignado por peso facturable
 *   + seguro (% del valor declarado) + gastos operativos
 *   + arancel e IVA de importación (0 con líneas DDP, que ya los incluyen en el flete)
 *
 * PVP = (coste aterrizado + coste de venta) / (1 − margen), redondeado a la escalera.
 */

const EPS = 1e-9;

export const DEFAULT_LADDER: readonly number[] = [
  9, 12, 15, 19, 22, 25, 29, 32, 35, 39, 42, 45, 49, 55, 59, 65, 69, 75, 79, 85, 89, 95, 99,
  ...Array.from({ length: 30 }, (_, i) => [100 + i * 10 + 5, 100 + i * 10 + 9]).flat(),
];

const isAscending = (a: readonly number[]) => a.every((v, i) => i === 0 || v > a[i - 1]);

/** Cambio USD→EUR por defecto: 1 € = 1,134 $ el 30/9/2026 (Trading Economics). Se edita en Ajustes. */
export const DEFAULT_USD_FX = { perEur: 1.134, asOf: '2026-09-30' } as const;

export const PricingConfigSchema = z.object({
  fx: z.object({
    /** Unidades de la moneda del proveedor por 1 € (¥/€). Si pagas en euros, 1. */
    rate: z.number().positive(),
    /** Diferencial de cambio de tu medio de pago (0,025 = 2,5 %). */
    spread: z.number().min(0).max(0.2).default(0),
    /** Fecha del cambio (AAAA-MM-DD). Vacía: es el supuesto de ejemplo, sin fecha. */
    asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD').nullish(),
  }),
  /** Cambio para las tarjetas de tarifas en dólares: dólares por 1 € y fecha del dato. */
  usdFx: z
    .object({
      perEur: z.number().positive(),
      asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD'),
    })
    .default({ ...DEFAULT_USD_FX }),
  /** Recargo del medio de pago sobre la mercancía (0,03 = 3 %). */
  payFee: z.number().min(0).max(0.2).default(0),
  /** Gastos operativos: fijos por unidad (envío interno, QC, etiqueta) + % sobre la mercancía (comisión del agente). */
  ops: z
    .object({
      perUnitEur: z.number().min(0).default(0),
      pctOfGoods: z.number().min(0).max(1).default(0),
    })
    .default({ perUnitEur: 0, pctOfGoods: 0 }),
  /** Solo líneas DAP. Con DDP se ignoran: el flete ya los incluye. */
  dutyRate: z.number().min(0).max(1).default(0),
  vatRe: z.number().min(0).max(1).default(0),
  /** Coste de venta por pedido: embalaje + entrega + reserva de devoluciones. */
  saleCostEur: z.number().min(0).default(0),
  /** Escalera de precios en €, ascendente. */
  ladder: z
    .array(z.number().positive())
    .min(1)
    .refine(isAscending, 'La escalera de precios debe ser estrictamente ascendente')
    .default([...DEFAULT_LADDER]),
});

export type PricingConfigInput = z.input<typeof PricingConfigSchema>;
export type PricingConfig = z.output<typeof PricingConfigSchema>;

export const parsePricingConfig = (input: unknown): PricingConfig => PricingConfigSchema.parse(input);

export const LineInputSchema = z.object({
  key: z.string().min(1),
  qty: z.number().int().positive(),
  /** Precio del proveedor por unidad, en su moneda. */
  unitPriceOrig: z.number().nonnegative(),
  /** Peso empaquetado por unidad (kg). */
  weightKg: z.number().positive(),
  /** Volumen empaquetado por unidad (cm³); el optimizado si se comprime o se apila. */
  volCm3: z.number().positive(),
  /** Sobrescribe `ops.perUnitEur` para esta línea. */
  opsPerUnitEur: z.number().min(0).optional(),
  /** Sobrescribe `dutyRate` para esta línea (solo DAP). */
  dutyRate: z.number().min(0).max(1).optional(),
});

export type LineInput = z.output<typeof LineInputSchema>;

export interface UnitCost {
  key: string;
  goodsCents: Cents; // mercancía convertida con el diferencial de cambio
  payFeeCents: Cents; // recargo del medio de pago
  freightCents: Cents; // flete asignado por peso facturable
  insuranceCents: Cents; // seguro sobre el valor declarado
  opsCents: Cents; // gastos operativos
  dutyCents: Cents; // 0 en DDP
  vatCents: Cents; // 0 en DDP
  landedCents: Cents; // suma de todo lo anterior
  lineFreightCents: Cents; // flete total asignado a la línea (qty unidades)
}

export interface ShipmentCost {
  quote: ShipmentQuote;
  units: UnitCost[];
}

/** Coste aterrizado por unidad de cada línea de un envío. */
export function landedCosts(
  input: { lines: readonly LineInput[]; boxes: readonly Box[]; tareKgPerBox?: number },
  rc: RateCard,
  cfg: PricingConfig,
): ShipmentCost {
  const { lines, boxes } = input;
  if (lines.length === 0) throw new RangeError('El envío no tiene líneas');
  if (new Set(lines.map((l) => l.key)).size !== lines.length) {
    throw new RangeError('Hay líneas con la misma clave');
  }

  const itemsKg = lines.reduce((a, l) => a + l.qty * l.weightKg, 0);
  const tareKg = (input.tareKgPerBox ?? 0) * boxes.length;
  const quote = quoteBoxes(boxes, itemsKg + tareKg, rc, { usdPerEur: cfg.usdFx.perEur });

  // Peso facturable de cada unidad: lo que pesa o lo que ocupa, lo que sea mayor.
  const unitWf = lines.map((l) => Math.max(l.weightKg, l.volCm3 / rc.volumetricDivisor));
  const lineFreight = allocate(
    quote.freightCents,
    lines.map((l, i) => l.qty * unitWf[i]),
  );

  const fxEff = cfg.fx.rate * (1 - cfg.fx.spread);
  const ddp = rc.taxHandling === 'DDP';

  const units = lines.map((l, i): UnitCost => {
    const goods = l.unitPriceOrig / fxEff;
    const declared = l.unitPriceOrig / cfg.fx.rate;
    const freight = lineFreight[i] / 100 / l.qty;
    const insurance = (rc.insurancePct / 100) * declared;
    const ops = (l.opsPerUnitEur ?? cfg.ops.perUnitEur) + cfg.ops.pctOfGoods * goods;
    const customsValue = declared + freight + insurance;
    const duty = ddp ? 0 : (l.dutyRate ?? cfg.dutyRate) * customsValue;
    const vat = ddp ? 0 : cfg.vatRe * (customsValue + duty);

    const parts = {
      goodsCents: toCents(goods),
      payFeeCents: toCents(goods * cfg.payFee),
      freightCents: toCents(freight),
      insuranceCents: toCents(insurance),
      opsCents: toCents(ops),
      dutyCents: toCents(duty),
      vatCents: toCents(vat),
    };
    const landedCents =
      parts.goodsCents +
      parts.payFeeCents +
      parts.freightCents +
      parts.insuranceCents +
      parts.opsCents +
      parts.dutyCents +
      parts.vatCents;

    return { key: l.key, ...parts, landedCents, lineFreightCents: lineFreight[i] };
  });

  return { quote, units };
}

// ---------------------------------------------------------------- precio

export type Rounding = 'up' | 'down' | 'nearest';

/** Lleva un importe (€) a la escalera. Fuera de la escalera: entero superior o inferior. */
export function ladderRound(eur: number, ladder: readonly number[], mode: Rounding = 'up'): number {
  const up = ladder.find((s) => s >= eur - EPS);
  const downs = ladder.filter((s) => s <= eur + EPS);
  const down = downs.length > 0 ? downs[downs.length - 1] : undefined;
  if (mode === 'up') return up ?? Math.ceil(eur - EPS);
  if (mode === 'down') return down ?? Math.floor(eur + EPS);
  if (up === undefined) return down ?? Math.round(eur);
  if (down === undefined) return up;
  return up - eur <= eur - down ? up : down;
}

function assertMargin(m: number): void {
  if (!(m >= 0 && m < 1)) throw new RangeError('El margen debe estar entre 0 y 1 (sin llegar a 1)');
}

/** Precio (€, sin redondear) que deja el margen `margin` sobre el precio de venta. */
export function priceForMargin(costCents: Cents, margin: number, saleCostCents: Cents): number {
  assertMargin(margin);
  return (costCents + saleCostCents) / (1 - margin) / 100;
}

/** Margen real a un precio dado: (precio − coste − coste de venta) / precio. */
export function marginAt(priceCents: Cents, costCents: Cents, saleCostCents: Cents): number {
  if (!(priceCents > 0)) throw new RangeError('El precio debe ser mayor que 0');
  return (priceCents - costCents - saleCostCents) / priceCents;
}

export interface PriceSuggestion {
  rawEur: number; // precio exacto para el margen pedido
  priceCents: Cents; // precio en la escalera
  marginAtPrice: number; // margen real al precio de la escalera
}

/** PVP = (coste + coste de venta) / (1 − margen), llevado a la escalera. */
export function suggestPrice(
  costCents: Cents,
  opts: { margin: number; cfg: Pick<PricingConfig, 'saleCostEur' | 'ladder'>; rounding?: Rounding },
): PriceSuggestion {
  const saleCostCents = toCents(opts.cfg.saleCostEur);
  const rawEur = priceForMargin(costCents, opts.margin, saleCostCents);
  const priceCents = toCents(ladderRound(rawEur, opts.cfg.ladder, opts.rounding ?? 'up'));
  return { rawEur, priceCents, marginAtPrice: marginAt(priceCents, costCents, saleCostCents) };
}

export type Light = 'GREEN' | 'AMBER' | 'RED';

/**
 * Semáforo antes de comprar: VERDE si el precio objetivo cabe en el mercado,
 * ÁMBAR si solo cabe el mínimo, ROJO si ni el mínimo cabe.
 */
export function viability(
  costCents: Cents,
  marketEur: number,
  opts: { minMargin: number; targetMargin: number; saleCostEur: number },
): { minEur: number; targetEur: number; light: Light } {
  const saleCostCents = toCents(opts.saleCostEur);
  const minEur = priceForMargin(costCents, opts.minMargin, saleCostCents);
  const targetEur = priceForMargin(costCents, opts.targetMargin, saleCostCents);
  const light: Light = targetEur <= marketEur + EPS ? 'GREEN' : minEur <= marketEur + EPS ? 'AMBER' : 'RED';
  return { minEur, targetEur, light };
}

export interface PackPrice {
  sumCents: Cents; // suma de los PVP sueltos
  priceCents: Cents; // precio del pack
  savingCents: Cents; // lo que ahorra el cliente
  limitedByFloor: boolean; // el suelo de margen impidió aplicar todo el descuento
  marginAtPrice: number;
}

/**
 * Precio de un outfit: suma de PVP con descuento, peldaño igual o inferior de la escalera,
 * nunca por debajo del margen mínimo del pack (que paga un solo coste de venta)
 * ni por encima de la suma de las piezas. «Ya la tengo» = llamar de nuevo sin esa pieza.
 */
export function packPrice(
  items: readonly { priceCents: Cents; costCents: Cents }[],
  opts: { discount: number; minMargin: number; cfg: Pick<PricingConfig, 'saleCostEur' | 'ladder'> },
): PackPrice {
  if (items.length < 2) throw new RangeError('Un pack necesita al menos 2 piezas');
  if (!(opts.discount >= 0 && opts.discount < 1)) throw new RangeError('Descuento no válido');

  const sumCents = items.reduce((a, it) => a + it.priceCents, 0);
  const costCents = items.reduce((a, it) => a + it.costCents, 0);
  const saleCostCents = toCents(opts.cfg.saleCostEur); // un solo pedido
  const floorEur = priceForMargin(costCents, opts.minMargin, saleCostCents);

  let priceEur = ladderRound((sumCents / 100) * (1 - opts.discount), opts.cfg.ladder, 'down');
  let limitedByFloor = false;
  if (priceEur < floorEur - EPS) {
    priceEur = ladderRound(floorEur, opts.cfg.ladder, 'up');
    limitedByFloor = true;
  }
  const priceCents = Math.min(toCents(priceEur), sumCents);

  return {
    sumCents,
    priceCents,
    savingCents: sumCents - priceCents,
    limitedByFloor,
    marginAtPrice: marginAt(priceCents, costCents, saleCostCents),
  };
}

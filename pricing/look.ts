import { DEFAULT_LADDER, packPrice } from './core';

/** Suelo de margen del pack de un outfit (SPEC §5.8). */
export const LOOK_MIN_MARGIN = 0.3;

/**
 * Precio del pack: el fijado a mano o el sugerido (suma con descuento, escalera y suelo del 30 %).
 * El fijado a mano manda, pero el look nunca cuesta más que las prendas sueltas (SPEC §5.8).
 */
export function outfitPackPrice(
  pieces: readonly { priceCents: number; costCents: number | null }[],
  discountPct: number,
  fixedCents: number | null,
  saleCostEur: number,
): { sumCents: number; packPriceCents: number } {
  const sumCents = pieces.reduce((a, p) => a + p.priceCents, 0);
  if (fixedCents) return { sumCents, packPriceCents: Math.min(fixedCents, sumCents) };
  if (pieces.length < 2) return { sumCents, packPriceCents: sumCents };
  const r = packPrice(
    pieces.map((p) => ({ priceCents: p.priceCents, costCents: p.costCents ?? 0 })),
    { discount: discountPct / 100, minMargin: LOOK_MIN_MARGIN, cfg: { saleCostEur, ladder: [...DEFAULT_LADDER] } },
  );
  return { sumCents, packPriceCents: r.priceCents };
}

export interface LookOutfit {
  discountPct: number;
  /** Precio fijado a mano para el look entero (o null). */
  packPriceCents: number | null;
  /** Todas las prendas del outfit (también las agotadas). */
  productIds: readonly number[];
}

export interface LookPiece {
  productId: number;
  priceCents: number;
  costCents: number | null;
}

/**
 * Regla del precio de look, la misma para la reserva, el presupuesto de Mi lista y la página del
 * outfit («Ya la tengo»):
 * - hacen falta al menos 2 prendas DISTINTAS del outfit (dos tallas de la misma no son un look);
 * - con el look entero vale el precio fijado a mano; con una parte, se calcula con esas piezas;
 * - nunca cuesta más que las prendas sueltas.
 * Si no se cumple, se paga la suma suelta (applies = false).
 */
export function lookPrice(
  outfit: LookOutfit,
  chosen: readonly LookPiece[],
  saleCostEur: number,
): { applies: boolean; sumCents: number; packPriceCents: number } {
  const sumCents = chosen.reduce((a, p) => a + p.priceCents, 0);
  const inOutfit = new Set(outfit.productIds);
  const ids = new Set(chosen.map((p) => p.productId));
  const applies = chosen.length >= 2 && ids.size === chosen.length && chosen.every((p) => inOutfit.has(p.productId));
  if (!applies) return { applies: false, sumCents, packPriceCents: sumCents };
  const whole = ids.size === inOutfit.size;
  const { packPriceCents } = outfitPackPrice(chosen, outfit.discountPct, whole ? outfit.packPriceCents : null, saleCostEur);
  return { applies: true, sumCents, packPriceCents };
}

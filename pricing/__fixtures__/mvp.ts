import { parsePricingConfig, type LineInput } from '../core';
import { EXAMPLE_ASSUMPTIONS, EXAMPLE_RATE_CARD, EXAMPLE_SALE_COST_EUR, EXAMPLE_SHIPMENT } from '../examples';
import type { Box } from '../ratecard';

/**
 * Supuestos del MVP (hipótesis de ejemplo, no una cotización real): los del Anexo A de la SPEC,
 * que también son los valores por defecto de Ajustes y el ejemplo del simulador.
 * Línea DDP «todo incluido»: aranceles e IVA de importación dentro del flete.
 */
export const cfg = parsePricingConfig({ ...EXAMPLE_ASSUMPTIONS, saleCostEur: EXAMPLE_SALE_COST_EUR });

export const rateCardDDP = EXAMPLE_RATE_CARD;

const KEYS = ['SUD', 'CAM', 'VAQ', 'GOR'];

export const lines: LineInput[] = EXAMPLE_SHIPMENT.lines.map((l, i) => ({
  key: KEYS[i],
  qty: l.qty,
  unitPriceOrig: l.unitPriceOrig,
  weightKg: l.weightKg,
  volCm3: l.l * l.w * l.h,
}));

export const boxes: Box[] = EXAMPLE_SHIPMENT.boxes;
export const TARE_KG_PER_BOX = EXAMPLE_SHIPMENT.tareKgPerBox;

/**
 * Dinero en céntimos enteros.
 * Los cálculos intermedios van en euros con decimales; se redondea al pasar a céntimos.
 */
export type Cents = number;

/**
 * Euros → céntimos con redondeo half-up estable frente al ruido de coma flotante
 * (1.005 € → 101 céntimos, no 100).
 */
export function toCents(eur: number): Cents {
  if (!Number.isFinite(eur)) throw new RangeError(`Importe no válido: ${eur}`);
  const cents = Number((eur * 100).toFixed(6));
  return Math.sign(cents) * Math.round(Math.abs(cents));
}

export const toEur = (cents: Cents): number => cents / 100;

/**
 * Reparte `totalCents` en proporción a `weights`. La suma del resultado es exactamente
 * `totalCents` (método del mayor resto; los empates se resuelven por orden de entrada).
 */
export function allocate(totalCents: Cents, weights: readonly number[]): Cents[] {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new RangeError('totalCents debe ser un entero mayor o igual que 0');
  }
  if (weights.length === 0) return [];
  if (weights.some((w) => !Number.isFinite(w) || w < 0)) {
    throw new RangeError('Los pesos deben ser números mayores o iguales que 0');
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new RangeError('La suma de los pesos no puede ser 0');

  const raw = weights.map((w) => (totalCents * w) / sum);
  const out = raw.map((r) => Math.floor(r));
  let rest = totalCents - out.reduce((a, b) => a + b, 0);

  const order = raw
    .map((r, i) => ({ frac: r - Math.floor(r), i }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    out[i] += 1;
    rest -= 1;
  }
  return out;
}

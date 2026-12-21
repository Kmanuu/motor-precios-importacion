/**
 * Códigos de referencia, slugs y mensajes de reserva.
 * Funciones puras: las usan la API (al crear) y la web (al mostrar y reservar).
 */

/** "Oversized Heavy Hoodie" → "oversized-heavy-hoodie" (sin tildes ni símbolos). */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ñ/g, 'n')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

/** Si el slug ya existe, añade -2, -3… */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  const root = slugify(base) || 'item';
  if (!taken.has(root)) return root;
  for (let n = 2; ; n += 1) {
    const candidate = `${root}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Prefijo de código válido: 2–4 letras o números en mayúscula (TOP, PAN, FIT). */
export const CODE_PREFIX_RE = /^[A-Z0-9]{2,4}$/;

export function normalizePrefix(prefix: string): string {
  const p = slugify(prefix).replace(/-/g, '').toUpperCase().slice(0, 4);
  if (!CODE_PREFIX_RE.test(p)) throw new RangeError(`Prefijo de código no válido: «${prefix}»`);
  return p;
}

/** TOP + 2 → "TOP-02" (mínimo dos cifras; crece solo: TOP-100). */
export function formatCode(prefix: string, n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('El número de código debe ser un entero ≥ 1');
  return `${normalizePrefix(prefix)}-${String(n).padStart(2, '0')}`;
}

/** Talla para el código: "l" → "L", "EU 42" → "EU42", "Talla única" → "TU". */
export function normalizeSize(size: string): string {
  const clean = slugify(size).toUpperCase();
  if (clean === 'TALLA-UNICA' || clean === 'UNICA' || clean === 'U') return 'TU';
  const compact = clean.replace(/-/g, '');
  if (!compact) throw new RangeError('La talla no puede estar vacía');
  return compact.slice(0, 8);
}

/** TOP-02 + L → "TOP-02-L" */
export const variantCode = (productCode: string, size: string): string =>
  `${productCode}-${normalizeSize(size)}`;

/** Alfabeto Crockford (sin I, L, O, U): no se confunde al teclear. */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** "R-7K2QF". `random` inyectable para los tests. */
export function reservationCode(random: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 5; i += 1) s += CROCKFORD[Math.floor(random() * CROCKFORD.length) % CROCKFORD.length];
  return `R-${s}`;
}

/**
 * Texto de búsqueda de una reserva tal como lo dicta o escribe alguien: «r7k2q», «R 7K2Q», «r-7k2qx».
 * Se queda en mayúsculas y sin separadores, con el guion tras la R si empieza por R: «R-7K2Q».
 * Sin R («7K2») busca por el trozo del código.
 */
export function reservationSearch(input: string): string {
  const s = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  return s.startsWith('R') ? `R-${s.slice(1)}` : s;
}

/** Importe en euros al estilo español: 44 €, 33,68 €. */
export const euro = (cents: number) =>
  (cents / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 });

export interface ReservationLine {
  code: string; // código de la talla: TOP-02-L
  title: string;
  size: string;
  qty: number;
  unitPriceCents: number;
}

/** Texto que se envía por Instagram o WhatsApp para coordinar la recogida y el pago en mano. */
export function reservationMessage(input: {
  reservationCode?: string;
  outfitCode?: string | null;
  lines: readonly ReservationLine[];
  totalCents: number;
}): string {
  const head = input.outfitCode ? `Hola, quiero reservar el outfit ${input.outfitCode}:` : 'Hola, quiero reservar:';
  const body = input.lines.map(
    (l) => `- ${l.code} · ${l.title} · talla ${l.size}${l.qty > 1 ? ` × ${l.qty}` : ''} · ${euro(l.unitPriceCents * l.qty)}`,
  );
  const tail = [`Total: ${euro(input.totalCents)}`];
  if (input.reservationCode) tail.push(`Código de reserva: ${input.reservationCode}`);
  tail.push('¿Cuándo puedo recogerlo y pagar en mano?');
  return [head, ...body, ...tail].join('\n');
}

/**
 * Mensaje para preguntar el precio de una prenda o de un outfit cuando la tienda no enseña precios.
 * Lleva el código y el título para que se sepa de qué hablas, la talla si ya la has elegido y, si se pasa,
 * el enlace a la ficha.
 */
export function priceInquiryMessage(input: {
  code: string;
  title: string;
  /** Talla elegida (prenda suelta). */
  size?: string | null;
  /** Para un outfit: una línea por pieza («TOP-02 · Camiseta · talla M»). */
  pieces?: readonly string[];
  url?: string;
}): string {
  const outfit = !!input.pieces?.length;
  const head = outfit
    ? `Hola, ¿cuánto cuesta el outfit ${input.code} (${input.title})?`
    : `Hola, ¿cuánto cuesta ${input.title} (${input.code})${input.size ? `, talla ${input.size}` : ''}?`;
  const lines = outfit ? ['Piezas:', ...input.pieces!.map((p) => `- ${p}`)] : [];
  const tail = input.url ? [input.url] : [];
  return [head, ...lines, ...tail].join('\n');
}

/** Mensaje de quien ya sabe el precio y quiere la prenda: se cierra la recogida y el pago en mano por chat. */
export function acceptPriceMessage(input: { code: string; title: string; size?: string | null; priceCents: number }): string {
  return `Hola, me quedo con ${input.title} (${input.code})${input.size ? `, talla ${input.size}` : ''}, a ${euro(input.priceCents)}. ¿Cuándo puedo recogerlo y pagar en mano?`;
}

/**
 * Enlace a Instagram con el mensaje prellenado. Meta solo documenta `ref`; `text` funciona
 * en muchas versiones de la app pero no en todas, así que la web ofrece también «Copiar mensaje».
 */
export function instagramLink(username: string, message: string): string {
  const user = username.replace(/^@/, '').trim();
  if (!/^[A-Za-z0-9._]{1,30}$/.test(user)) throw new RangeError(`Usuario de Instagram no válido: «${username}»`);
  return `https://ig.me/m/${user}?text=${encodeURIComponent(message)}`;
}

/** Enlace a WhatsApp con el mensaje prellenado (teléfono en formato internacional). */
export function whatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length < 8) throw new RangeError(`Teléfono no válido: «${phone}»`);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

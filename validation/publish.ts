/**
 * Regla de publicación del MVP: solo bloquean título, precio, fotos y variantes de stock válidas.
 * Marca, composición, fabricante, autenticidad o procedencia NO bloquean; como mucho generan avisos.
 */

export const MIN_PHOTOS = 1;

export interface PublishCandidate {
  title?: string | null;
  priceCents?: number | null;
  availability?: 'IN_HAND' | 'ON_ORDER' | null;
  images: readonly { basePath: string }[];
  variants: readonly { size: string; stock: number }[];
  composition?: string | null;
}

export interface PublishCheck {
  ok: boolean;
  errors: string[];
  notices: string[];
}

export function checkPublishable(p: PublishCandidate): PublishCheck {
  const errors: string[] = [];

  if ((p.title ?? '').trim().length < 3) errors.push('Falta el título (mínimo 3 caracteres).');
  if (!Number.isInteger(p.priceCents) || (p.priceCents ?? 0) <= 0) errors.push('Falta un precio mayor que 0.');
  if (p.images.filter((i) => i.basePath.trim() !== '').length < MIN_PHOTOS) errors.push('Falta al menos una foto.');
  if (p.variants.length === 0) errors.push('Falta al menos una talla.');

  const seen = new Set<string>();
  for (const v of p.variants) {
    const size = v.size.trim();
    if (!size) errors.push('Hay una talla sin nombre.');
    else if (seen.has(size.toLowerCase())) errors.push(`Talla repetida: ${size}.`);
    seen.add(size.toLowerCase());
    if (!Number.isInteger(v.stock) || v.stock < 0) errors.push(`Stock no válido en la talla ${size || '?'}.`);
  }

  const inHand = (p.availability ?? 'IN_HAND') === 'IN_HAND';
  if (inHand && p.variants.length > 0 && p.variants.every((v) => v.stock === 0)) {
    errors.push('No hay stock en ninguna talla: añade stock o márcala «bajo pedido».');
  }

  const notices: string[] = [];
  if (!p.composition?.trim()) notices.push('Sin composición: conviene mostrarla en la ficha antes de vender.');

  return { ok: errors.length === 0, errors, notices };
}

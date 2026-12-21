import { describe, expect, it } from 'vitest';
import {
  acceptPriceMessage,
  formatCode,
  instagramLink,
  normalizePrefix,
  normalizeSize,
  priceInquiryMessage,
  reservationCode,
  reservationSearch,
  reservationMessage,
  slugify,
  uniqueSlug,
  variantCode,
  whatsappLink,
} from './index';

describe('slugs', () => {
  it('quita tildes y símbolos', () => {
    expect(slugify('Partes de Arriba')).toBe('partes-de-arriba');
    expect(slugify('  Pantalón de chándal ')).toBe('pantalon-de-chandal');
    expect(slugify('Oversized Heavy Hoodie!')).toBe('oversized-heavy-hoodie');
  });

  it('evita duplicados', () => {
    expect(uniqueSlug('Cargo Pants', new Set(['cargo-pants', 'cargo-pants-2']))).toBe('cargo-pants-3');
    expect(uniqueSlug('Cargo Pants', new Set())).toBe('cargo-pants');
  });
});

describe('códigos de referencia', () => {
  it('formatea con dos cifras mínimo', () => {
    expect(formatCode('top', 2)).toBe('TOP-02');
    expect(formatCode('FIT', 1)).toBe('FIT-01');
    expect(formatCode('PAN', 123)).toBe('PAN-123');
  });

  it('valida el prefijo', () => {
    expect(normalizePrefix('Pan')).toBe('PAN');
    expect(() => normalizePrefix('X')).toThrow(RangeError);
    expect(() => formatCode('TOP', 0)).toThrow(RangeError);
  });

  it('añade la talla normalizada', () => {
    expect(variantCode('TOP-02', 'l')).toBe('TOP-02-L');
    expect(variantCode('CAL-01', 'EU 42')).toBe('CAL-01-EU42');
    expect(variantCode('GOR-03', 'Talla única')).toBe('GOR-03-TU');
    expect(() => normalizeSize('  ')).toThrow(RangeError);
  });

  it('genera códigos de reserva sin letras ambiguas', () => {
    const seq = [0, 0.1, 0.5, 0.9, 0.99];
    let i = 0;
    const code = reservationCode(() => seq[i++]);
    expect(code).toBe('R-03GWZ');
    for (let n = 0; n < 200; n += 1) expect(reservationCode()).toMatch(/^R-[0-9A-HJKMNP-TV-Z]{5}$/);
  });
});

describe('mensaje y enlaces de reserva', () => {
  const message = reservationMessage({
    reservationCode: 'R-7K2QF',
    lines: [{ code: 'TOP-02-L', title: 'Oversized Heavy Hoodie', size: 'L', qty: 1, unitPriceCents: 3900 }],
    totalCents: 3900,
  });

  it('incluye código, talla, total y el código de reserva', () => {
    expect(message).toContain('TOP-02-L');
    expect(message).toContain('talla L');
    expect(message).toMatch(/Total: 39\s€/);
    expect(message).toContain('R-7K2QF');
  });

  it('menciona el outfit cuando se reserva un pack', () => {
    const m = reservationMessage({ outfitCode: 'FIT-01', lines: [], totalCents: 9900 });
    expect(m.startsWith('Hola, quiero reservar el outfit FIT-01:')).toBe(true);
  });

  it('construye el enlace de Instagram con el texto codificado', () => {
    const link = instagramLink('@outfits.atumedida', message);
    expect(link.startsWith('https://ig.me/m/outfits.atumedida?text=')).toBe(true);
    expect(decodeURIComponent(link.split('?text=')[1])).toBe(message);
    expect(() => instagramLink('usuario con espacios', message)).toThrow(RangeError);
  });

  it('construye el enlace de WhatsApp', () => {
    expect(whatsappLink('+34 600 11 22 33', 'hola')).toBe('https://wa.me/34600112233?text=hola');
    expect(() => whatsappLink('123', 'hola')).toThrow(RangeError);
  });
});

describe('reservationSearch', () => {
  it('normaliza el código como se dicta o se escribe', () => {
    expect(reservationSearch('r7k2qx')).toBe('R-7K2QX');
    expect(reservationSearch(' R 7K2 ')).toBe('R-7K2');
    expect(reservationSearch('r-7k2qx')).toBe('R-7K2QX');
    expect(reservationSearch('7k2')).toBe('7K2');
  });
});

describe('mensaje para preguntar el precio', () => {
  it('prenda suelta: título, código y talla si se ha elegido', () => {
    expect(priceInquiryMessage({ code: 'CAL-01', title: 'Nike Air Force 1', size: '42' })).toBe('Hola, ¿cuánto cuesta Nike Air Force 1 (CAL-01), talla 42?');
    expect(priceInquiryMessage({ code: 'CAL-01', title: 'Nike Air Force 1' })).toBe('Hola, ¿cuánto cuesta Nike Air Force 1 (CAL-01)?');
  });

  it('con enlace, lo pone en su propia línea', () => {
    expect(priceInquiryMessage({ code: 'TOP-02', title: 'Sudadera', size: 'M', url: 'https://tienda.test/p/TOP-02' })).toBe(
      'Hola, ¿cuánto cuesta Sudadera (TOP-02), talla M?\nhttps://tienda.test/p/TOP-02',
    );
  });

  it('outfit: lista las piezas', () => {
    const m = priceInquiryMessage({ code: 'FIT-01', title: 'Look calle', pieces: ['TOP-02 · Sudadera · talla M', 'PAN-01 · Cargo · talla 32'] });
    expect(m.split('\n')).toEqual(['Hola, ¿cuánto cuesta el outfit FIT-01 (Look calle)?', 'Piezas:', '- TOP-02 · Sudadera · talla M', '- PAN-01 · Cargo · talla 32']);
  });
});

describe('mensaje de «me quedo con ella»', () => {
  it('lleva la prenda, la talla y el precio acordado', () => {
    const m = acceptPriceMessage({ code: 'TOP-05', title: 'Sudadera Tech', size: 'M', priceCents: 5990 });
    expect(m).toContain('Sudadera Tech (TOP-05), talla M, a ');
    expect(m).toMatch(/59,90\s€/);
    expect(m).toContain('pagar en mano');
  });

  it('sin talla no la menciona', () => {
    expect(acceptPriceMessage({ code: 'TOP-05', title: 'Sudadera', priceCents: 5000 })).not.toContain('talla');
  });
});

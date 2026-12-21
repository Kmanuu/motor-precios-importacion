import { describe, expect, it } from 'vitest';
import { checkPublishable, type PublishCandidate } from './publish';
import { EXAMPLE_RATE_CARD, EXAMPLE_SHIPMENT } from '../pricing';
import { CompliancePartyInput, ProductInput, ProductQuery, ProductUpdateInput, RateCardsSetting, SimulationInput, TypeInput } from './schemas';

const base: PublishCandidate = {
  title: 'Oversized Heavy Hoodie',
  priceCents: 3900,
  availability: 'IN_HAND',
  images: [{ basePath: '/uploads/2026/09/abc' }],
  variants: [
    { size: 'M', stock: 2 },
    { size: 'L', stock: 0 },
  ],
};

describe('checkPublishable', () => {
  it('publica con título, precio, foto y tallas válidas aunque falten marca y composición', () => {
    const r = checkPublishable(base);
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.notices).toHaveLength(1);
  });

  it('no depende de autenticidad ni procedencia', () => {
    const withExtras = { ...base, composition: '100 % algodón', authenticity: { result: 'FAIL' }, purchaseProof: null };
    const r = checkPublishable(withExtras);
    expect(r).toEqual({ ok: true, errors: [], notices: [] });
  });

  it('bloquea sin título, precio, fotos o tallas', () => {
    const r = checkPublishable({ ...base, title: ' ', priceCents: 0, images: [], variants: [] });
    expect(r.ok).toBe(false);
    expect(r.errors).toHaveLength(4);
  });

  it('bloquea tallas repetidas y stock negativo', () => {
    const r = checkPublishable({
      ...base,
      variants: [
        { size: 'M', stock: 1 },
        { size: 'm', stock: -1 },
      ],
    });
    expect(r.errors).toEqual(['Talla repetida: m.', 'Stock no válido en la talla m.']);
  });

  it('sin stock solo se publica bajo pedido', () => {
    const noStock = { ...base, variants: [{ size: 'M', stock: 0 }] };
    expect(checkPublishable(noStock).ok).toBe(false);
    expect(checkPublishable({ ...noStock, availability: 'ON_ORDER' }).ok).toBe(true);
  });
});

describe('esquemas de entrada', () => {
  it('ProductInput acepta un producto sin marca', () => {
    const p = ProductInput.parse({ title: 'Cargo Pants', typeId: 2, priceCents: 4500 });
    expect(p.brandId).toBeUndefined();
    expect(p.condition).toBe('NEW');
    expect(p.variants).toEqual([]);
  });

  it('ProductInput acepta marca opcional como null o id', () => {
    expect(ProductInput.parse({ title: 'Cargo Pants', typeId: 2, priceCents: 4500, brandId: null }).brandId).toBeNull();
    expect(ProductInput.parse({ title: 'Cargo Pants', typeId: 2, priceCents: 4500, brandId: 7 }).brandId).toBe(7);
    expect(() => ProductInput.parse({ title: 'Cargo Pants', typeId: 2, priceCents: 4500, brandId: 0 })).toThrow();
  });

  it('TypeInput normaliza el prefijo y rechaza los no válidos', () => {
    expect(TypeInput.parse({ name: 'Partes de arriba', code: 'top' }).code).toBe('TOP');
    expect(TypeInput.parse({ name: 'Sudaderas', code: '' }).code).toBeNull();
    expect(() => TypeInput.parse({ name: 'X', code: 'TOOLONG' })).toThrow();
  });

  it('ProductQuery deja la marca sin definir si no se filtra', () => {
    const q = ProductQuery.parse({ type: 'sudaderas' });
    expect(q.brand).toBeUndefined();
    expect(q.page).toBe(1);
    expect(ProductQuery.parse({ brand: 'nombre-marca', page: '2' })).toMatchObject({ brand: 'nombre-marca', page: 2 });
  });
});

describe('edición parcial de prendas', () => {
  it('ProductUpdateInput no inventa valores: lo que no llega sigue sin llegar', () => {
    expect(ProductUpdateInput.parse({ warnings: 'Mantener lejos del fuego.' })).toEqual({ warnings: 'Mantener lejos del fuego.' });
    // El alta sí rellena sus valores por defecto.
    expect(ProductInput.parse({ title: 'X', typeId: 1, priceCents: 100 })).toMatchObject({ variants: [], images: [], tagIds: [], condition: 'NEW' });
  });

  it('fabricante o responsable: el nombre es obligatorio y los textos vacíos pasan a null', () => {
    expect(CompliancePartyInput.parse({ name: ' Taller ', address: '', contact: 'hola@ejemplo.test' })).toEqual({ name: 'Taller', address: null, contact: 'hola@ejemplo.test' });
    expect(CompliancePartyInput.safeParse({ name: '', address: 'Calle Mayor 1' }).success).toBe(false);
  });
});

describe('simulador', () => {
  it('acepta el envío del §5.6 y aplica los márgenes por defecto del semáforo', () => {
    const s = SimulationInput.parse({ lineId: 'EJ-DDP', ...EXAMPLE_SHIPMENT });
    expect([s.minMargin, s.targetMargin]).toEqual([0.35, 0.5]);
  });

  it('rechaza prendas repetidas, un mínimo por encima del objetivo y medidas a 0', () => {
    const base = { lineId: 'EJ-DDP', ...EXAMPLE_SHIPMENT };
    expect(SimulationInput.safeParse({ ...base, lines: [EXAMPLE_SHIPMENT.lines[0], { ...EXAMPLE_SHIPMENT.lines[1], name: 'SUDADERA' }] }).success).toBe(false);
    expect(SimulationInput.safeParse({ ...base, minMargin: 0.6, targetMargin: 0.5 }).success).toBe(false);
    expect(SimulationInput.safeParse({ ...base, boxes: [{ l: 0, w: 45, h: 42 }] }).success).toBe(false);
  });

  it('tarjetas de Ajustes: al menos una y sin identificadores repetidos', () => {
    expect(RateCardsSetting.safeParse([EXAMPLE_RATE_CARD]).success).toBe(true);
    expect(RateCardsSetting.safeParse([]).success).toBe(false);
    expect(RateCardsSetting.safeParse([EXAMPLE_RATE_CARD, EXAMPLE_RATE_CARD]).success).toBe(false);
  });
});

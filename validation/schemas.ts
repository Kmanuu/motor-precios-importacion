import { z } from 'zod';
import { CODE_PREFIX_RE } from '../codes';
import { PricingAssumptionsSchema, RateCardSchema } from '../pricing';

/** Esquemas de entrada compartidos por la API (validación) y la web (formularios). */

const trimmed = (max: number) => z.string().trim().min(1, 'Obligatorio').max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullish();
const id = z.number().int().positive();

/** Campos de un tipo de prenda, sin valores por defecto (alta y edición parcial). */
const typeFields = {
  name: trimmed(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(CODE_PREFIX_RE, 'De 2 a 4 letras o números (TOP, PAN…)')
    .nullish()
    .or(z.literal('').transform(() => null)),
  parentId: id.nullish(),
  inMenu: z.boolean(),
  sizeSystem: optionalText(20),
  measureFields: z.array(z.string().trim().min(1).max(30)).max(8),
};

export const TypeInput = z.object({
  ...typeFields,
  inMenu: typeFields.inMenu.default(true),
  measureFields: typeFields.measureFields.default([]),
});
export type TypeInput = z.input<typeof TypeInput>;

/** Edición parcial de un tipo: con TypeInput.partial(), archivar ({ archived: true }) borraba sus medidas y lo volvía a meter en el menú. */
export const TypeUpdateInput = z.object(typeFields).partial().extend({ archived: z.boolean().optional() });
export type TypeUpdateInput = z.input<typeof TypeUpdateInput>;

/** Marcas y etiquetas: solo nombre (el slug lo genera la API). */
export const BrandInput = z.object({ name: trimmed(80) });
export type BrandInput = z.input<typeof BrandInput>;

export const TagInput = z.object({ name: trimmed(60), group: optionalText(40) });
export type TagInput = z.input<typeof TagInput>;

export const VariantInput = z.object({
  size: trimmed(20),
  stock: z.number().int().min(0).default(0),
  measurements: z.record(z.string(), z.number().min(0).max(500)).nullish(),
});

export const ImageRef = z.object({
  basePath: z.string().trim().min(1).max(255),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  alt: optionalText(160),
});

export const CONDITIONS = ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR'] as const;
export const AVAILABILITIES = ['IN_HAND', 'ON_ORDER'] as const;

/**
 * Fabricante o persona responsable en la UE (Reglamento (UE) 2023/988, GPSR, art. 19): nombre,
 * dirección postal y un contacto electrónico (email o web). Opcional: no bloquea la publicación.
 */
export const CompliancePartyInput = z.object({
  name: trimmed(120),
  address: optionalText(300),
  contact: optionalText(160),
});
export type CompliancePartyInput = z.input<typeof CompliancePartyInput>;

/** Campos de una prenda, sin valores por defecto: los comparten el alta y la edición parcial. */
const productFields = {
  title: trimmed(120),
  description: optionalText(5000),
  typeId: id,
  /** Opcional: una prenda básica puede no tener marca. */
  brandId: id.nullish(),
  tagIds: z.array(id).max(10),
  condition: z.enum(CONDITIONS),
  availability: z.enum(AVAILABILITIES),
  leadDaysMin: z.number().int().min(0).max(120).nullish(),
  leadDaysMax: z.number().int().min(0).max(120).nullish(),
  priceCents: z.number().int().positive('El precio debe ser mayor que 0'),
  costCents: z.number().int().min(0).nullish(),
  color: optionalText(40),
  composition: optionalText(255),
  care: optionalText(255),
  // Seguridad del producto (GPSR): opcionales, se ven en la ficha si existen.
  manufacturer: CompliancePartyInput.nullish(),
  euResponsible: CompliancePartyInput.nullish(),
  warnings: optionalText(2000),
  variants: z.array(VariantInput).max(20),
  images: z.array(ImageRef).max(12),
};

/** Alta: lo que no llega toma su valor por defecto. */
export const ProductInput = z.object({
  ...productFields,
  tagIds: productFields.tagIds.default([]),
  condition: productFields.condition.default('NEW'),
  availability: productFields.availability.default('IN_HAND'),
  variants: productFields.variants.default([]),
  images: productFields.images.default([]),
});
export type ProductInput = z.input<typeof ProductInput>;

/**
 * Edición (PATCH): solo cambia lo que llega. Sin valores por defecto: con ProductInput.partial(),
 * zod 4 rellenaba variants, images y tagIds con [] y la edición borraba tallas, fotos y etiquetas.
 */
export const ProductUpdateInput = z.object(productFields).partial();
export type ProductUpdateInput = z.input<typeof ProductUpdateInput>;

export const OutfitItemInput = z.object({
  productId: id,
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

/** Campos de un outfit, sin valores por defecto (alta y edición parcial). */
const outfitFields = {
  title: trimmed(120),
  description: optionalText(5000),
  imagePath: z.string().trim().max(255).nullish(),
  imageWidth: z.number().int().positive().nullish(),
  imageHeight: z.number().int().positive().nullish(),
  discountPct: z.number().int().min(0).max(50),
  packPriceCents: z.number().int().positive().nullish(),
  tagIds: z.array(id).max(10),
  items: z.array(OutfitItemInput).max(12),
};

export const OutfitInput = z.object({
  ...outfitFields,
  discountPct: outfitFields.discountPct.default(10),
  tagIds: outfitFields.tagIds.default([]),
  items: outfitFields.items.default([]),
});
export type OutfitInput = z.input<typeof OutfitInput>;

/** Edición parcial de un outfit: con OutfitInput.partial() se borraban sus piezas y el descuento volvía al 10 %. */
export const OutfitUpdateInput = z.object(outfitFields).partial();
export type OutfitUpdateInput = z.input<typeof OutfitUpdateInput>;

export const ReservationInput = z.object({
  items: z
    .array(z.object({ variantCode: z.string().trim().min(3).max(30), qty: z.number().int().min(1).max(5) }))
    .min(1, 'La reserva está vacía')
    .max(12)
    // Una talla dos veces se reserva con su cantidad, no en dos líneas (y no cuenta como dos piezas del look).
    .refine((items) => new Set(items.map((i) => i.variantCode.toUpperCase())).size === items.length, 'Hay una talla repetida en la reserva'),
  outfitCode: z.string().trim().max(12).nullish(),
  channel: z.enum(['INSTAGRAM', 'WHATSAPP']).default('INSTAGRAM'),
  /** Trampa para bots: debe llegar vacío. */
  website: z.string().max(0).optional(),
});
export type ReservationInput = z.input<typeof ReservationInput>;

/** «Preguntar el precio» con un toque: prenda, talla opcional y el identificador anónimo del navegador. */
export const PriceRequestInput = z.object({
  productCode: z.string().trim().min(3).max(20),
  size: z.string().trim().max(10).nullish(),
  token: z.string().regex(/^[A-Za-z0-9_-]{16,40}$/, 'Identificador no válido'),
  /** Opcional: @usuario de Instagram o teléfono para que le avisen. */
  contact: z.string().trim().max(60).nullish(),
  /** Trampa para bots: debe llegar vacío. */
  website: z.string().max(0).optional(),
});
export type PriceRequestInput = z.input<typeof PriceRequestInput>;

/** Respuesta del panel: el precio que se le dice al cliente y una nota opcional. */
export const PriceAnswerInput = z.object({
  priceCents: z.number().int().min(1, 'Pon un precio').max(1_000_000),
  note: z.string().trim().max(200).nullish(),
});
export type PriceAnswerInput = z.input<typeof PriceAnswerInput>;

export const RESERVATION_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'EXPIRED'] as const;

/** Filtros públicos del catálogo: /api/products?type=sudaderas&brand=marca&size=M */
export const ProductQuery = z.object({
  type: z.string().trim().max(90).optional(),
  brand: z.string().trim().max(90).optional(),
  tag: z.string().trim().max(70).optional(),
  size: z.string().trim().max(20).optional(),
  condition: z.enum(CONDITIONS).optional(),
  q: z.string().trim().max(80).optional(),
  /** new = «Destacadas» (orden manual del panel); recent = lo último publicado. */
  sort: z.enum(['new', 'recent', 'price_asc', 'price_desc']).default('new'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});
export type ProductQuery = z.output<typeof ProductQuery>;

export const LoginInput = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

// ---------------------------------------------------------------- simulador «¿Me compensa?»

/** Tarjetas de tarifas guardadas en Ajustes: al menos una y sin identificadores repetidos. */
export const RateCardsSetting = z
  .array(RateCardSchema)
  .min(1, 'Hace falta al menos una tarjeta de tarifas')
  .max(10)
  .refine((cards) => new Set(cards.map((c) => c.lineId)).size === cards.length, 'Hay dos tarjetas con el mismo identificador');

/** Portada: outfit destacado y orden de las secciones (cada una una vez). */
export const HOME_SECTIONS = ['winter', 'how', 'outfits', 'new'] as const;
export const HomeSetting = z.object({
  featuredOutfitCode: z.string().trim().max(12).nullable(),
  sections: z
    .array(z.object({ id: z.enum(HOME_SECTIONS), visible: z.boolean() }))
    .length(HOME_SECTIONS.length)
    .refine((s) => new Set(s.map((x) => x.id)).size === s.length, 'Cada sección una sola vez'),
});

/** Plazo por defecto de «bajo pedido» en Ajustes: rellena el alta al elegir esa disponibilidad. */
export const LeadDaysSetting = z
  .object({ min: z.number().int().min(0).max(120), max: z.number().int().min(0).max(120) })
  .refine((d) => d.min <= d.max, { message: 'El mínimo no puede superar al máximo', path: ['min'] });

/** Supuestos del motor guardados en Ajustes (cambio, recargo de pago, operativos, aranceles). */
export const PricingAssumptionsSetting = PricingAssumptionsSchema;

const cm = z.number().positive('Mayor que 0').max(300);

/** Una prenda del envío tal como se teclea: precio en la moneda del proveedor y medidas embalada. */
export const SimulationLineInput = z.object({
  name: trimmed(40),
  qty: z.number().int().min(1).max(999),
  unitPriceOrig: z.number().min(0).max(100_000),
  weightKg: z.number().positive('Mayor que 0').max(30),
  l: cm,
  w: cm,
  h: cm,
  /** Precio al que se vende algo parecido en el mercado (€): activa el semáforo. */
  marketEur: z.number().positive().max(10_000).nullish(),
});

export const SimulationInput = z
  .object({
    lineId: z.string().trim().min(1, 'Elige una tarjeta de tarifas'),
    lines: z.array(SimulationLineInput).min(1, 'Añade al menos una prenda').max(50),
    boxes: z
      .array(z.object({ l: cm, w: cm, h: cm, realKg: z.number().positive().max(100).nullish() }))
      .min(1, 'Añade al menos una caja')
      .max(10),
    tareKgPerBox: z.number().min(0).max(5).default(0),
    /** Líneas DAP: sumar aduana e IVA estimados (o los de Ajustes) como coste. */
    includeTaxes: z.boolean().default(true),
    /** Márgenes del semáforo: mínimo y objetivo (0,35 = 35 %). */
    minMargin: z.number().min(0).max(0.9).default(0.35),
    targetMargin: z.number().min(0).max(0.9).default(0.5),
  })
  .refine((s) => new Set(s.lines.map((l) => l.name.toLowerCase())).size === s.lines.length, {
    message: 'Hay dos prendas con el mismo nombre',
    path: ['lines'],
  })
  .refine((s) => s.minMargin <= s.targetMargin, { message: 'El margen mínimo no puede superar al objetivo', path: ['minMargin'] });
export type SimulationInput = z.input<typeof SimulationInput>;

/** GET /api/outfits/:code/price?sin=TOP-01,PAN-02: piezas que la clienta ya tiene («Ya la tengo»). */
export const OutfitPriceQuery = z.object({
  sin: z
    .string()
    .max(300)
    .optional()
    .transform((v) => (v ?? '').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean))
    .pipe(z.array(z.string().regex(/^[A-Z0-9]{2,4}-\d{2,4}$/, 'Código de prenda no válido')).max(12)),
});

/** GET /api/admin/reservations?status=PENDING&q=r7k2q: con q se busca por código en todos los estados. */
export const ReservationListQuery = z.object({
  status: z.enum(RESERVATION_STATUSES).optional(),
  q: z.string().trim().max(20).optional(),
});

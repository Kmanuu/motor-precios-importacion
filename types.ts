/** Tipos de las respuestas de la API pública, compartidos con la web. */

import type { ShipmentQuote } from './pricing';

export type Condition = 'NEW' | 'LIKE_NEW' | 'GOOD' | 'FAIR';
export type Availability = 'IN_HAND' | 'ON_ORDER';

export interface BrandRef {
  name: string;
  slug: string;
}

export interface TypeNode {
  id: number;
  name: string;
  slug: string;
  code: string | null;
  parentId: number | null;
  inMenu: boolean;
  archived?: boolean;
  sizeSystem?: string | null;
  measureFields?: string[];
  children: TypeNode[];
}

export interface ImageDTO {
  basePath: string;
  width: number;
  height: number;
  alt: string | null;
}

export interface VariantDTO {
  code: string;
  size: string;
  available: number;
  measurements: Record<string, number> | null;
}

export interface ProductCardDTO {
  code: string;
  slug: string;
  title: string;
  priceCents: number;
  condition: Condition;
  availability: Availability;
  /** null si la prenda no tiene marca. */
  brand: BrandRef | null;
  type: { name: string; slug: string };
  image: ImageDTO | null;
  sizes: string[];
  soldOut: boolean;
}

/** Fabricante o responsable en la UE, tal como se enseña en la ficha. */
export interface CompliancePartyDTO {
  name: string;
  address: string | null;
  contact: string | null;
}

export interface ProductDetailDTO extends ProductCardDTO {
  description: string | null;
  color: string | null;
  composition: string | null;
  care: string | null;
  manufacturer: CompliancePartyDTO | null;
  euResponsible: CompliancePartyDTO | null;
  warnings: string | null;
  leadDaysMin: number | null;
  leadDaysMax: number | null;
  images: ImageDTO[];
  variants: VariantDTO[];
  outfits: { code: string; slug: string; title: string; imagePath: string | null }[];
}

export interface Paged<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

/** Facetas disponibles para el catálogo filtrado: solo lo que tiene productos publicados. */
export interface ProductFacets {
  brands: (BrandRef & { count: number })[];
  sizes: string[];
}

export interface OutfitPieceDTO {
  x: number;
  y: number;
  product: ProductCardDTO & { variants: VariantDTO[] };
}

export type OutfitState = 'AVAILABLE' | 'PARTIAL' | 'SOLD';

export interface OutfitDTO {
  code: string;
  slug: string;
  title: string;
  description: string | null;
  imagePath: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  sumCents: number;
  packPriceCents: number;
  state: OutfitState;
  pieces: OutfitPieceDTO[];
}

/** Secciones de la portada debajo del outfit destacado, en el orden en que salen. */
export type HomeSectionId = 'winter' | 'how' | 'outfits' | 'new';
export interface HomeConfig {
  /** Outfit del primer pantallazo; null = automático (el primero que se puede comprar entero). */
  featuredOutfitCode: string | null;
  sections: { id: HomeSectionId; visible: boolean }[];
}

/** Portada por defecto: destacado automático y las cuatro secciones visibles en este orden. */
export const DEFAULT_HOME: HomeConfig = {
  featuredOutfitCode: null,
  sections: [
    { id: 'winter', visible: true },
    { id: 'how', visible: true },
    { id: 'outfits', visible: true },
    // «Más pedido» queda apagado: la portada ya enseña lo más buscado y lo más famoso de cada sector (se enciende desde Portada).
    { id: 'new', visible: false },
  ],
};

export interface PublicSettings {
  shopName: string;
  instagram: string | null;
  whatsapp: string | null;
  holdHours: number;
  /** false = la tienda no enseña precios: en su lugar, «Preguntar el precio» por Instagram o WhatsApp. */
  showPrices: boolean;
  /** Zona y horario de recogida; null si no se ha puesto (entonces no se enseña). */
  pickup: string | null;
  /** Portada configurable desde el panel. */
  home: HomeConfig;
}

export interface ReservationResult {
  code: string;
  expiresAt: string;
  totalCents: number;
  message: string;
  links: { instagram: string | null; whatsapp: string | null };
}

/** POST /api/reservations/quote: lo que costaría reservar ahora «Mi lista», sin apartar nada. */
export interface ReservationQuote {
  totalCents: number;
  /** Outfit cuyo precio de look se aplica, o null si se cobra cada prenda suelta. */
  outfitCode: string | null;
  lines: { variantCode: string; qty: number; unitPriceCents: number }[];
}

/** POST /api/admin/pricing/simulate: «¿Me compensa?» de un envío con una tarjeta de Ajustes. */
export interface SimulationPrice {
  rawEur: number; // PVP exacto para el margen
  priceCents: number; // PVP en la escalera
  marginAtPrice: number; // margen real a ese PVP
}

export interface SimulationUnit {
  key: string; // nombre de la prenda
  qty: number;
  originCents: number; // precio del proveedor en € al cambio oficial (base del «× origen»)
  goodsCents: number;
  payFeeCents: number;
  freightCents: number;
  insuranceCents: number;
  opsCents: number;
  dutyCents: number;
  vatCents: number;
  landedCents: number;
  p40: SimulationPrice;
  p50: SimulationPrice;
  /** Solo si se dio precio de mercado. */
  viability: { marketEur: number; minEur: number; targetEur: number; light: 'GREEN' | 'AMBER' | 'RED' } | null;
}

export interface SimulationResult {
  lineId: string;
  taxHandling: 'DDP' | 'DAP';
  quote: ShipmentQuote;
  /** Cambio usado para pasar el flete a euros (solo si la tarjeta va en dólares). */
  usdFx: { perEur: number; asOf: string } | null;
  /** Arancel e IVA sumados como coste (líneas DAP con el interruptor encendido); null si no se suman. */
  importTaxes: { dutyRate: number; vatRe: number } | null;
  units: SimulationUnit[];
}

/** GET /api/outfits/:code/price: precio de lo que queda del look tras quitar lo que ya tienes. */
export interface OutfitPriceDTO {
  /** Si se aplica el precio de look (al menos 2 piezas distintas disponibles). */
  applies: boolean;
  /** Suma suelta de las piezas que quedan. */
  sumCents: number;
  /** Lo que se paga: precio de look si se aplica; si no, la suma suelta. */
  packPriceCents: number;
  /** Códigos de las piezas que cuentan (disponibles y no marcadas como «ya la tengo»). */
  pieces: string[];
}

/** Estado de una petición de precio. */
export type PriceRequestStatus = 'OPEN' | 'ANSWERED' | 'DISMISSED';

/** Lo que ve el cliente de su petición: el estado y, si ya está, el precio que le han dicho. */
export interface PriceRequestDTO {
  id: number;
  productCode: string;
  size: string | null;
  /** El contacto que dejó el propio cliente (@usuario o teléfono), si lo dejó. */
  contact: string | null;
  status: PriceRequestStatus;
  priceCents: number | null;
  note: string | null;
  createdAt: string;
  answeredAt: string | null;
}

/** Lo que ve el panel: además, quién la hace y de qué prenda. */
export interface AdminPriceRequestDTO extends PriceRequestDTO {
  product: { id: number; code: string; title: string; priceCents: number; costCents: number | null; brand: string | null; image: { basePath: string } | null };
}

import { db } from '../db/client.ts';

export interface StoreSettings {
  free_shipping_threshold: number;
  shipping_fee: number;
  cod_fee: number;
}

export interface ProductImageDto {
  id: number;
  url: string;
  alt_text: string;
  sort_order: number;
}

export interface ReviewDto {
  id: number;
  author_name: string;
  city: string;
  rating: number;
  comment: string;
  verified_purchase: boolean;
  created_at: string;
}

export interface ProductDisplayOptionsDto {
  description_indent: 'none' | 'first-line' | 'block';
  description_align: 'left' | 'justify' | 'center';
  highlights_indent: number;
  image_fit: 'smart' | 'cover' | 'contain';
  image_padding: number;
}

export const DEFAULT_PRODUCT_DISPLAY_OPTIONS: ProductDisplayOptionsDto = {
  description_indent: 'none',
  description_align: 'left',
  highlights_indent: 0,
  image_fit: 'smart',
  image_padding: 0,
};

export interface ProductDto {
  id: number;
  slug: string;
  name: string;
  category: string;
  short_description: string;
  long_description: string;
  features: string[];
  price: number;
  mrp: number;
  discount_percent: number;
  stock: number;
  rating: number;
  tags: string[];
  country_of_origin: string;
  manufacturer: string;
  is_active: boolean;
  sort_order: number;
  display_options: ProductDisplayOptionsDto;
  images: ProductImageDto[];
  reviews?: ReviewDto[];
}

interface RawProductRow {
  id: number;
  slug: string;
  name: string;
  category: string;
  short_description: string;
  long_description: string;
  features_json: string;
  price: number;
  mrp: number;
  stock: number;
  rating: number;
  tags_json: string;
  country_of_origin: string;
  manufacturer: string;
  is_active: number;
  sort_order?: number;
  layout_json?: string | null;
}

export async function getStoreSettings(): Promise<StoreSettings> {
  const rows = await db.query<{ setting_key: string; setting_value: string }>(
    'SELECT setting_key, setting_value FROM settings'
  );
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.setting_key, Number(row.setting_value));
  }
  return {
    free_shipping_threshold: Number.isFinite(map.get('free_shipping_threshold'))
      ? Number(map.get('free_shipping_threshold'))
      : 499,
    shipping_fee: Number.isFinite(map.get('shipping_fee')) ? Number(map.get('shipping_fee')) : 49,
    cod_fee: Number.isFinite(map.get('cod_fee')) ? Number(map.get('cod_fee')) : 29,
  };
}

function safeParseArray(jsonStr: string): string[] {
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function safeParseDisplayOptions(jsonStr?: string | null): ProductDisplayOptionsDto {
  if (!jsonStr) return { ...DEFAULT_PRODUCT_DISPLAY_OPTIONS };
  try {
    const parsed = JSON.parse(jsonStr) as Partial<ProductDisplayOptionsDto>;
    return {
      description_indent:
        parsed.description_indent === 'first-line' || parsed.description_indent === 'block'
          ? parsed.description_indent
          : 'none',
      description_align:
        parsed.description_align === 'justify' || parsed.description_align === 'center'
          ? parsed.description_align
          : 'left',
      highlights_indent:
        Number.isInteger(parsed.highlights_indent) &&
        Number(parsed.highlights_indent) >= 0 &&
        Number(parsed.highlights_indent) <= 2
          ? Number(parsed.highlights_indent)
          : 0,
      image_fit:
        parsed.image_fit === 'cover' || parsed.image_fit === 'contain'
          ? parsed.image_fit
          : 'smart',
      image_padding:
        Number.isInteger(parsed.image_padding) &&
        Number(parsed.image_padding) >= 0 &&
        Number(parsed.image_padding) <= 3
          ? Number(parsed.image_padding)
          : 0,
    };
  } catch {
    return { ...DEFAULT_PRODUCT_DISPLAY_OPTIONS };
  }
}

export function computeDiscountPercent(price: number, mrp: number): number {
  if (mrp > price && mrp > 0) {
    return Math.round(((mrp - price) / mrp) * 100);
  }
  return 0;
}

export async function getAllProducts(includeInactive = false): Promise<ProductDto[]> {
  const sql = includeInactive
    ? 'SELECT * FROM products ORDER BY sort_order ASC, id ASC'
    : 'SELECT * FROM products WHERE is_active = 1 ORDER BY sort_order ASC, id ASC';
  const rows = await db.query<RawProductRow>(sql);

  const images = await db.query<ProductImageDto & { product_id: number }>(
    'SELECT id, product_id, url, alt_text, sort_order FROM product_images ORDER BY sort_order ASC, id ASC'
  );

  const imageMap = new Map<number, ProductImageDto[]>();
  for (const img of images) {
    const list = imageMap.get(img.product_id) ?? [];
    list.push({
      id: img.id,
      url: img.url,
      alt_text: img.alt_text,
      sort_order: img.sort_order,
    });
    imageMap.set(img.product_id, list);
  }

  return rows.map((row) => ({
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    category: row.category,
    short_description: row.short_description,
    long_description: row.long_description,
    features: safeParseArray(row.features_json),
    price: Number(row.price),
    mrp: Number(row.mrp),
    discount_percent: computeDiscountPercent(Number(row.price), Number(row.mrp)),
    stock: Number(row.stock),
    rating: Number(row.rating),
    tags: safeParseArray(row.tags_json),
    country_of_origin: row.country_of_origin,
    manufacturer: row.manufacturer,
    is_active: Boolean(row.is_active),
    sort_order: Number(row.sort_order ?? 0),
    display_options: safeParseDisplayOptions(row.layout_json),
    images: imageMap.get(Number(row.id)) ?? [],
  }));
}

export async function getProductBySlug(slug: string): Promise<ProductDto | null> {
  const row = await db.queryOne<RawProductRow>(
    'SELECT * FROM products WHERE slug = ? AND is_active = 1',
    [slug]
  );
  if (!row) return null;

  const images = await db.query<ProductImageDto>(
    'SELECT id, url, alt_text, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order ASC, id ASC',
    [row.id]
  );

  const reviews = await db.query<Omit<ReviewDto, 'verified_purchase'> & { verified_purchase: number }>(
    'SELECT id, author_name, city, rating, comment, verified_purchase, created_at FROM reviews WHERE product_id = ? ORDER BY id DESC',
    [row.id]
  );

  return {
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    category: row.category,
    short_description: row.short_description,
    long_description: row.long_description,
    features: safeParseArray(row.features_json),
    price: Number(row.price),
    mrp: Number(row.mrp),
    discount_percent: computeDiscountPercent(Number(row.price), Number(row.mrp)),
    stock: Number(row.stock),
    rating: Number(row.rating),
    tags: safeParseArray(row.tags_json),
    country_of_origin: row.country_of_origin,
    manufacturer: row.manufacturer,
    is_active: Boolean(row.is_active),
    sort_order: Number(row.sort_order ?? 0),
    display_options: safeParseDisplayOptions(row.layout_json),
    images,
    reviews: reviews.map((r) => ({
      ...r,
      rating: Number(r.rating),
      verified_purchase: Boolean(r.verified_purchase),
    })),
  };
}

export interface CouponRow {
  id: number;
  code: string;
  description: string;
  discount_type: string;
  discount_value: number;
  min_order_amount: number;
  first_order_only: number;
  is_active: number;
}

export async function evaluateCoupon(
  rawCode: string,
  subtotal: number,
  phone?: string
): Promise<{ valid: boolean; discountAmount: number; code: string; message: string }> {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { valid: false, discountAmount: 0, code: '', message: 'Enter a coupon code.' };
  }

  const coupon = await db.queryOne<CouponRow>(
    'SELECT * FROM coupons WHERE code = ? AND is_active = 1',
    [code]
  );
  if (!coupon) {
    return { valid: false, discountAmount: 0, code, message: 'Invalid or expired coupon code.' };
  }

  if (subtotal < Number(coupon.min_order_amount)) {
    return {
      valid: false,
      discountAmount: 0,
      code,
      message: `Minimum order value of ₹${coupon.min_order_amount} required for ${code}.`,
    };
  }

  if (Boolean(coupon.first_order_only) && phone) {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (cleanPhone.length === 10) {
      const prevOrder = await db.queryOne<{ id: number }>(
        `SELECT id FROM orders WHERE phone = ? AND order_status NOT IN ('cancelled') AND payment_status != 'failed' LIMIT 1`,
        [cleanPhone]
      );
      if (prevOrder) {
        return {
          valid: false,
          discountAmount: 0,
          code,
          message: `${code} is valid only on your first Gharzy order.`,
        };
      }
    }
  }

  let discountAmount = 0;
  if (coupon.discount_type === 'percent') {
    discountAmount = Math.round((subtotal * Number(coupon.discount_value)) / 100);
  } else {
    discountAmount = Number(coupon.discount_value);
  }
  discountAmount = Math.min(discountAmount, subtotal);

  return {
    valid: true,
    discountAmount,
    code,
    message: `${code} applied — you save ₹${discountAmount}!`,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const CARD_METADATA: Record<
  string,
  Record<string, { title: string; subtitle: string; rows: [string, string][] }>
> = {
  'magic-face-wash': {
    'texture.svg': {
      title: 'Botanical Gel Texture',
      subtitle: 'Soap-Free Daily Cleanser',
      rows: [
        ['Skin Feel', 'Cooling, non-drying foam'],
        ['Key Extracts', 'Aloe Vera · Niacinamide · Citrus'],
        ['pH Balance', '5.5 skin-friendly daily pH'],
        ['Usage', 'Morning & evening wet face'],
      ],
    },
    'specs.svg': {
      title: 'Pack & Compliance Specs',
      subtitle: 'Gharzy Magic Face Wash',
      rows: [
        ['Net Volume', '100 ml flip-top tube'],
        ['Shelf Life', '24 months from mfg.'],
        ['Skin Types', 'Normal, oily & combination'],
        ['Origin', 'Formulated & packed in India'],
      ],
    },
  },
  'electric-lint-remover': {
    'specs.svg': {
      title: 'Precision Blade Specs',
      subtitle: 'Gharzy Electric Lint Remover',
      rows: [
        ['Blade System', '6-leaf stainless rotary cutter'],
        ['Guard Mesh', 'Honeycomb anti-snag steel'],
        ['Battery', 'USB-C · 60 min runtime'],
        ['Safety', 'Auto cut-off when guard opens'],
      ],
    },
    'inbox.svg': {
      title: 'What Is In The Box',
      subtitle: 'Ready for Immediate Use',
      rows: [
        ['Main Unit', 'Cordless Lint Remover (Teal)'],
        ['Cable', 'USB-A to USB-C charging cord'],
        ['Care Tool', 'Soft bristle blade brush'],
        ['Bin', 'Snap-off clear fuzz collector'],
      ],
    },
  },
  'automatic-liquid-soap-dispenser': {
    'specs.svg': {
      title: 'Touchless Sensor Specs',
      subtitle: 'Wall-Mounted Dispenser',
      rows: [
        ['Trigger Speed', '0.25s infrared palm sensor'],
        ['Tank Volume', '300 ml wide-mouth reservoir'],
        ['Flow Control', '3-level liquid output'],
        ['Water Rating', 'IPX4 bathroom splash-safe'],
      ],
    },
    'inbox.svg': {
      title: 'No-Drill Wall Mounting',
      subtitle: 'Tile, Glass & Granite Ready',
      rows: [
        ['Dispenser', 'Matte off-white & steel unit'],
        ['Mount', 'Heavy-duty waterproof pad'],
        ['Charging', 'USB-C rechargeable cell'],
        ['Compatibility', 'Standard liquid handwash'],
      ],
    },
  },
  'rechargeable-nose-ear-trimmer': {
    'specs.svg': {
      title: 'Rotary Grooming Specs',
      subtitle: 'Quiet Precision Trimmer',
      rows: [
        ['Cutter Head', '360° dual-edge steel cone'],
        ['Motor Speed', '6,500 RPM low-vibration'],
        ['Run Time', '90 min per USB-C charge'],
        ['Cleaning', 'Detachable washable tip'],
      ],
    },
    'inbox.svg': {
      title: 'Travel Kit Contents',
      subtitle: 'Compact Everyday Grooming',
      rows: [
        ['Trimmer', 'Brushed alloy & charcoal body'],
        ['Protection', 'Snap-on travel dust cap'],
        ['Charging', 'USB-C cable included'],
        ['Maintenance', 'Mini cleaning brush'],
      ],
    },
  },
  'silicone-scalp-massager-brush': {
    'specs.svg': {
      title: 'Ergonomic Brush Design',
      subtitle: '100% Food-Grade Silicone',
      rows: [
        ['Bristles', 'Flexible tapered massage tips'],
        ['Construction', 'Seamless mould (zero trapped water)'],
        ['Diameter', '8.2 cm palm-fit grip'],
        ['Weight', '54 g lightweight wet grip'],
      ],
    },
    'inbox.svg': {
      title: 'Two Ways To Use',
      subtitle: 'Wet Shampoo or Dry Oiling',
      rows: [
        ['In Shower', 'Circular strokes build rich lather'],
        ['Oil Massage', 'Gentle stimulation on dry scalp'],
        ['Nail Care', 'Keeps manicures chip-free'],
        ['Hair Types', 'Straight, curly, thick & fine'],
      ],
    },
  },
  'motion-sensor-led-night-light': {
    'specs.svg': {
      title: 'Smart Lighting Specs',
      subtitle: '3000K Warm Amber Glow',
      rows: [
        ['Motion Range', '120° angle · up to 3 metres'],
        ['Auto Off', '20 seconds after exit'],
        ['Modes', 'Auto Motion / Always On / Off'],
        ['Standby', 'Up to 45 days per charge'],
      ],
    },
    'inbox.svg': {
      title: 'Peel, Stick & Snap Mount',
      subtitle: 'Zero Wiring Required',
      rows: [
        ['LED Puck', 'Built-in rear neodymium magnet'],
        ['Wall Pads', '2x adhesive steel discs'],
        ['Charging', 'USB-C cable included'],
        ['Best Spots', 'Almirahs, stairs, bedside, kitchen'],
      ],
    },
  },
};

export function renderProductCardSvg(slug: string, variant: string): string | null {
  const productMeta = CARD_METADATA[slug];
  if (!productMeta) return null;
  const card = productMeta[variant];
  if (!card) return null;

  const rowsSvg = card.rows
    .map(([label, val], idx) => {
      const y = 215 + idx * 78;
      return `
        <g transform="translate(72, ${y})">
          <rect x="0" y="0" width="656" height="60" rx="10" fill="#FFFFFF" stroke="#E4DFD7" stroke-width="1"/>
          <text x="22" y="36" font-family="Inter, system-ui, sans-serif" font-size="16" font-weight="600" fill="#0F4C5C">${escapeXml(label)}</text>
          <text x="634" y="36" text-anchor="end" font-family="Inter, system-ui, sans-serif" font-size="16" font-weight="400" fill="#374347">${escapeXml(val)}</text>
        </g>
      `;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FAF8F5"/>
      <stop offset="100%" stop-color="#F1ECE4"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg)"/>
  <rect x="32" y="32" width="736" height="536" rx="18" fill="none" stroke="#E2DDD4" stroke-width="1.5"/>
  <text x="72" y="96" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="600" letter-spacing="1.5" fill="#E86A50">${escapeXml(card.subtitle.toUpperCase())}</text>
  <text x="72" y="142" font-family="Poppins, system-ui, sans-serif" font-size="34" font-weight="700" fill="#182226">${escapeXml(card.title)}</text>
  <line x1="72" y1="176" x2="728" y2="176" stroke="#DFD9CF" stroke-width="1"/>
  ${rowsSvg}
  <text x="72" y="544" font-family="Inter, system-ui, sans-serif" font-size="13" fill="#5A676B">Gharzy · Quality Checked for Indian Homes</text>
</svg>`;
}

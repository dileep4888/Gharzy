import { z } from 'zod';

export function sanitizeText(value: string, maxLen = 500): string {
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeRichText(value: string, maxLen = 2500): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\t/g, '    ')
    .trimEnd()
    .slice(0, maxLen);
}

export function sanitizeFeatureText(value: string, maxLen = 240): string {
  const hadIndent = /^(\s{2,}|\t|↳\s*)/.test(value);
  const body = sanitizeText(value.replace(/^(\s+|↳\s*)/, ''), maxLen - (hadIndent ? 2 : 0));
  if (!body) return '';
  return hadIndent ? `  ${body}` : body;
}

export function normalizeIndianPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export const cartItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(20),
});

export const createOrderSchema = z.object({
  customerName: z.string().trim().min(2, 'Enter your full name').max(120),
  phone: z
    .string()
    .transform((v) => normalizeIndianPhone(v))
    .refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit Indian mobile number'),
  email: z.string().trim().email('Enter a valid email address').max(180),
  addressLine: z.string().trim().min(8, 'Enter house/flat no., building, and street').max(300),
  landmark: z.string().trim().max(150).optional().default(''),
  city: z.string().trim().min(2, 'Enter city').max(80),
  state: z.string().trim().min(2, 'Enter state').max(80),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian pincode'),
  paymentMethod: z.enum(['online', 'cod']),
  couponCode: z.string().trim().max(40).optional().default(''),
  items: z.array(cartItemSchema).min(1, 'Your cart is empty').max(12),
});

export const pincodeCheckSchema = z.object({
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian pincode'),
});

export const couponValidateSchema = z.object({
  code: z.string().trim().min(2).max(40),
  subtotal: z.number().int().nonnegative(),
  phone: z.string().optional().default(''),
});

export const reviewCreateSchema = z.object({
  authorName: z.string().trim().min(2, 'Enter your name').max(80),
  city: z.string().trim().min(2, 'Enter your city').max(60),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(8, 'Please share a short review (min 8 chars)').max(600),
});

export const razorpayVerifySchema = z.object({
  orderCode: z.string().trim().min(4).max(40),
  razorpayOrderId: z.string().trim().min(4).max(120),
  razorpayPaymentId: z.string().trim().min(4).max(120),
  razorpaySignature: z.string().trim().min(8).max(200),
});

export const adminAuthSchema = z.object({
  email: z.string().trim().email('Enter a valid admin email').max(180),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const ORDER_STATUSES = [
  'pending',
  'paid',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
] as const;

export const adminOrderStatusSchema = z.object({
  orderStatus: z.enum(ORDER_STATUSES),
});

export const productDisplayOptionsSchema = z.object({
  description_indent: z.enum(['none', 'first-line', 'block']).default('none'),
  description_align: z.enum(['left', 'justify', 'center']).default('left'),
  highlights_indent: z.number().int().min(0).max(2).default(0),
  image_fit: z.enum(['smart', 'cover', 'contain']).default('smart'),
  image_padding: z.number().int().min(0).max(3).default(0),
});

export const adminProductReorderSchema = z.object({
  orderedIds: z.array(z.number().int().positive()).min(1).max(500),
});

export const adminProductUpdateSchema = z.object({
  name: z.string().trim().min(2).max(180).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  short_description: z.string().trim().min(8).max(300).optional(),
  long_description: z.string().min(15).max(2500).optional(),
  features: z.array(z.string().min(2).max(240)).min(1).max(12).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
  price: z.number().int().min(1).max(200000),
  mrp: z.number().int().min(1).max(200000),
  stock: z.number().int().min(0).max(100000),
  is_active: z.boolean(),
  sort_order: z.number().int().min(0).max(100000).optional(),
  display_options: productDisplayOptionsSchema.optional(),
  country_of_origin: z.string().trim().min(2).max(120),
  manufacturer: z.string().trim().min(2).max(200),
  images: z
    .array(
      z.object({
        url: z.string().trim().min(1).max(1000),
        alt_text: z.string().trim().min(1).max(240),
      })
    )
    .max(6)
    .optional(),
});

export const adminImportFetchSchema = z.object({
  url: z.string().trim().max(1500).optional().default(''),
  html: z.string().max(3_000_000).optional().default(''),
  platform: z.enum(['amazon', 'flipkart', 'meesho']).optional(),
});

export const adminProductCreateSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(180),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,110}$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
    .optional(),
  category: z.string().trim().min(2).max(80).default('Home & Personal Care'),
  short_description: z.string().trim().min(8, 'Enter a short description').max(300),
  long_description: z.string().min(15, 'Enter a detailed description').max(2500),
  features: z.array(z.string().min(2).max(240)).min(1).max(12),
  price: z.number().int().min(1).max(200000),
  mrp: z.number().int().min(1).max(200000),
  stock: z.number().int().min(0).max(100000).default(25),
  rating: z.number().min(1).max(5).optional().default(4.7),
  tags: z.array(z.string().trim().min(1).max(60)).max(12).optional().default([]),
  country_of_origin: z.string().trim().min(2).max(120),
  manufacturer: z.string().trim().min(2).max(200),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(100000).optional(),
  display_options: productDisplayOptionsSchema.optional(),
  mirrorImages: z.boolean().optional().default(true),
  images: z
    .array(
      z.object({
        url: z.string().trim().min(1).max(1000),
        alt_text: z.string().trim().min(1).max(240),
      })
    )
    .max(6)
    .optional()
    .default([]),
});

export const adminCouponCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,24}$/, 'Code must be 3–24 alphanumeric characters'),
  description: z.string().trim().min(4).max(240),
  discount_type: z.enum(['flat', 'percent']),
  discount_value: z.number().int().min(1).max(5000),
  min_order_amount: z.number().int().min(0).max(50000),
  first_order_only: z.boolean().default(false),
});

export const adminSettingsUpdateSchema = z.object({
  free_shipping_threshold: z.number().int().min(0).max(50000),
  shipping_fee: z.number().int().min(0).max(2000),
  cod_fee: z.number().int().min(0).max(2000),
});

export interface ProductImage {
  id: number;
  url: string;
  alt_text: string;
  sort_order: number;
}

export interface ProductReview {
  id: number;
  author_name: string;
  city: string;
  rating: number;
  comment: string;
  verified_purchase: boolean;
  created_at: string;
}

export interface ProductDisplayOptions {
  description_indent: 'none' | 'first-line' | 'block';
  description_align: 'left' | 'justify' | 'center';
  highlights_indent: number;
  image_fit: 'smart' | 'cover' | 'contain';
  image_padding: number;
}

export interface Product {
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
  sort_order?: number;
  display_options?: ProductDisplayOptions;
  images: ProductImage[];
  reviews?: ProductReview[];
}

export interface StoreSettings {
  free_shipping_threshold: number;
  shipping_fee: number;
  cod_fee: number;
}

export interface StoreConfig {
  storeName: string;
  tagline: string;
  currency: string;
  supportWhatsapp: string;
  supportEmail: string;
  businessAddress: string;
  grievanceOfficerName: string;
  grievanceOfficerEmail: string;
  razorpayConfigured: boolean;
  razorpayTestMode?: boolean;
  settings: StoreSettings;
}

export interface CartItem {
  productId: number;
  slug: string;
  name: string;
  price: number;
  mrp: number;
  image: string;
  stock: number;
  quantity: number;
}

export interface OrderItemSummary {
  productName: string;
  productSlug: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderResult {
  orderId: number;
  orderCode: string;
  customerName: string;
  phone: string;
  email: string;
  addressLine: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  paymentMethod: 'online' | 'cod';
  paymentStatus: string;
  orderStatus: string;
  subtotal: number;
  discountAmount: number;
  couponCode: string | null;
  shippingFee: number;
  codFee: number;
  totalAmount: number;
  items: OrderItemSummary[];
}

export interface TrackedOrder {
  orderCode: string;
  customerName: string;
  city: string;
  state: string;
  pincode: string;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  subtotal: number;
  discountAmount: number;
  couponCode: string | null;
  shippingFee: number;
  codFee: number;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  items: {
    product_name: string;
    product_slug: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }[];
}

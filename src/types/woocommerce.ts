export interface ProductImage {
  id: number;
  src: string;
  thumbnail?: string;
  alt?: string;
}

export interface ProductAttributeTerm {
  id?: number;
  name: string;
  slug: string;
}

export interface ProductAttribute {
  id: number;
  name: string;
  taxonomy: string;
  slug?: string;
  has_variations?: boolean;
  terms?: ProductAttributeTerm[];
  /** Compatibilidad con respuestas antiguas/integraciones. */
  options?: string[];
}

export interface Product {
  id: number;
  name: string;
  slug: string;
  type: string;
  description?: string;
  short_description?: string;
  sku?: string;
  prices: {
    price: string;
    regular_price: string;
    sale_price: string;
    currency_code: string;
    currency_symbol: string;
    currency_minor_unit: number;
  };
  images: ProductImage[];
  categories: { id: number; name: string; slug: string }[];
  attributes: ProductAttribute[];
  variations?: number[];
  is_in_stock?: boolean;
  low_stock_remaining?: number | null;
  is_purchasable?: boolean;
  /** Compatibilidad tipada con integraciones antiguas; no se usa como fuente principal. */
  purchasable?: boolean;
  review_count?: number;
  average_rating?: string | number;
  add_to_cart?: {
    text?: string;
    description?: string;
    url?: string;
    minimum?: number;
    maximum?: number;
    multiple_of?: number;
  };
}

export interface CartItem {
  key: string;
  id: number;
  quantity: number;
  name: string;
  prices: {
    price: string;
    regular_price: string;
    sale_price: string;
    currency_code: string;
    currency_symbol: string;
    currency_minor_unit: number;
  };
  totals?: {
    line_subtotal?: string;
    line_total?: string;
  };
  images: ProductImage[];
  variation?: { attribute: string; value: string }[];
  low_stock_remaining?: number | null;
  quantity_limits?: {
    minimum: number;
    maximum: number;
    multiple_of: number;
    editable: boolean;
  };
}

export interface Cart {
  items: CartItem[];
  items_count: number;
  needs_shipping: boolean;
  needs_payment: boolean;
  has_calculated_shipping: boolean;
  payment_methods: string[];
  payment_requirements: string[];
  shipping_rates?: any[];
  totals: {
    total_items: string;
    total_items_tax: string;
    total_fees: string;
    total_fees_tax: string;
    total_discount: string;
    total_discount_tax: string;
    total_shipping: string;
    total_shipping_tax: string;
    total_price: string;
    total_tax: string;
    currency_code: string;
    currency_symbol: string;
    currency_minor_unit: number;
  };
}

export interface Checkout {
  billing_address: Record<string, string>;
  shipping_address: Record<string, string>;
  payment_methods?: string[];
  payment_requirements?: string[];
  __experimentalCart?: Cart | null;
  shipping_rates?: any[];
  totals: any;
  order_id?: number;
  status?: string;
  payment_method?: string;
  payment_result?: {
    payment_status?: string;
    payment_details?: Record<string, unknown>;
    redirect_url?: string;
  };
}

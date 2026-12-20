export interface AuthUser {
  id: number;
  email: string;
  name: string;
  phone: string | null;
  role: 'customer' | 'employee' | 'manager' | 'admin';
  active: boolean;
  emailVerified: boolean;
  notificationPrefs: { orderUpdates?: boolean; promotions?: boolean; support?: boolean };
  loyaltyPoints: number;
  createdAt?: string;
}

export interface ProductSummary {
  id: number;
  slug: string;
  name: string;
  sku: string;
  barcode?: string | null;
  species: string;
  speciesName: string;
  category: string;
  categoryName: string;
  subcategory: string;
  brand: string | null;
  image: string | null;
  images: string[];
  priceCents: number;
  listPriceCents: number;
  discountPercent: number;
  stockAvailable: number;
  inStock: boolean;
  isFeatured: boolean;
  isSubscriptionEligible: boolean;
  description?: string;
  costCents?: number;
  lowStockThreshold?: number;
  weightGrams?: number | null;
  dimensionsMm?: { length: number | null; width: number | null; height: number | null };
  variations?: { name: string; options: string[] }[];
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShippingOption {
  method: 'home_delivery' | 'local_delivery';
  label: string;
  available: boolean;
  costCents: number;
  etaMinDays: number | null;
  etaMaxDays: number | null;
  note: string;
}

export interface Pricing {
  subtotalCents: number;
  discountCents: number;
  discountCode: string | null;
  discountLabel: string | null;
  freeShipping: boolean;
  shippingOptions: ShippingOption[];
  fulfillmentMethod: string | null;
  shippingCents: number;
  taxCents: number;
  taxRateBps: number;
  taxNote: string;
  loyaltyDiscountCents: number;
  totalCents: number;
}

export interface CartLine {
  productId: number;
  slug: string;
  name: string;
  sku: string;
  image: string | null;
  quantity: number;
  unitPriceCents: number;
  listPriceCents: number;
  lineSubtotalCents: number;
  lineDiscountCents: number;
  lineTotalCents: number;
  stockAvailable: number;
  automaticDiscountNames: string[];
}

export interface CartView {
  cartId: string | null;
  discountCode: string | null;
  lines: CartLine[];
  pricing: Pricing | null;
  itemCount: number;
  message?: string;
}

export interface OrderItem {
  id: number;
  productId: number;
  name: string;
  sku: string;
  unitPriceCents: number;
  quantity: number;
  lineDiscountCents: number;
  lineTotalCents: number;
  isSubscriptionEligible: boolean;
}

export interface OrderEvent {
  id: number;
  type: string;
  message: string;
  visibleToCustomer: boolean;
  createdAt: string;
  by: string | null;
}

export interface RefundRecord {
  id: number;
  amountCents: number;
  reason: string | null;
  restock: boolean;
  stripeRefundId: string | null;
  createdAt: string;
  createdByName: string | null;
}

export interface OrderView {
  id: number;
  orderNumber: string;
  userId: number | null;
  status: string;
  paymentStatus: string;
  fulfillmentMethod: string | null;
  customer: { name: string; email: string; phone: string | null };
  shipping: { line1: string | null; line2: string | null; city: string | null; state: string | null; zip: string | null };
  deliveryInstructions: string | null;
  subtotalCents: number;
  discountCents: number;
  discountCode: string | null;
  loyaltyDiscountCents: number;
  taxCents: number;
  taxRateBps: number;
  taxNote: string | null;
  shippingCents: number;
  totalCents: number;
  currency: string;
  tracking: { number: string | null; carrier: string | null };
  paymentMethod: string | null;
  refundedCents: number;
  loyaltyPointsEarned: number;
  loyaltyPointsRedeemed: number;
  reservationExpiresAt: string | null;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  events: OrderEvent[];
  refunds: RefundRecord[];
}

export interface StoreInfo {
  name: string;
  email: string;
  phone: string;
  supportHours: string;
}

export interface PublicSettings {
  store: StoreInfo;
  announcement: { enabled: boolean; text: string; displayText: string };
  shipping: {
    methods: { home_delivery: { enabled: boolean }; local_delivery: { enabled: boolean } };
  };
  loyalty: { enabled: boolean; earnPointsPerDollar: number; redeemPointsPerDollar: number; minRedeemPoints: number; expiryDays: number };
  seo: { title: string; description: string; ogImage: string; social: { instagram: string; facebook: string; x: string; yelp: string } };
  catalog: { demoData: boolean; demoNotice: string };
}

export interface Recommendation {
  productId: number;
  slug: string;
  name: string;
  image: string | null;
  priceCents: number;
  listPriceCents: number;
  species: string;
  category: string;
  brand: string | null;
  stockAvailable: number;
  reason: string;
  section: string;
}

export interface HomeData {
  settings: PublicSettings;
  species: { slug: string; name: string; tagline: string; description: string; image: string }[];
  productCategories: { slug: string; name: string; tagline: string; image: string }[];
  featuredProducts: ProductSummary[];
  bestSellers: { productId: number; slug: string; name: string; image: string | null; priceCents: number; listPriceCents: number; unitsSold: number; stockAvailable: number }[];
  recommendations: Recommendation[];
  catalogStats: { products: number; lowStockCount: number; outOfStockCount: number };
}

export function formatMoney(cents: number | null | undefined): string {
  const value = (Number(cents) || 0) / 100;
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function formatCentsInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return ((Number(cents) || 0) / 100).toFixed(2);
}

export function dollarsToCents(value: string | number): number {
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Pending Payment',
  paid: 'Paid',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  in_transit: 'In Transit',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  unpaid: 'Unpaid',
  paid: 'Paid',
  failed: 'Failed',
  refunded: 'Refunded',
  partially_refunded: 'Partly refunded',
};

export const FULFILLMENT_LABELS: Record<string, string> = {
  home_delivery: 'Home delivery',
  local_delivery: 'Local delivery',
};

export const STATUS_TONES: Record<string, string> = {
  pending_payment: 'bg-orange/20 text-orange-dark',
  paid: 'bg-sage text-forest',
  processing: 'bg-sage text-forest',
  packed: 'bg-sage text-forest',
  shipped: 'bg-sage text-forest',
  in_transit: 'bg-sage text-forest',
  delivered: 'bg-forest text-cream',
  cancelled: 'bg-red-100 text-red-700',
  refunded: 'bg-charcoal/10 text-charcoal',
  partially_refunded: 'bg-orange/20 text-orange-dark',
  unpaid: 'bg-orange/20 text-orange-dark',
  failed: 'bg-red-100 text-red-700',
  open: 'bg-orange/20 text-orange-dark',
  pending: 'bg-sage text-forest',
  resolved: 'bg-forest text-cream',
  closed: 'bg-charcoal/10 text-charcoal',
};

export const SPECIES_LABELS: Record<string, string> = {
  dogs: 'Dogs',
  cats: 'Cats',
  birds: 'Birds',
  fish: 'Fish & Aquatic Pets',
  'small-pets': 'Small Pets',
};

export const CATEGORY_LABELS: Record<string, string> = {
  'pet-food': 'Pet Food',
  'toys-accessories': 'Toys & Accessories',
  'grooming-hygiene': 'Grooming & Hygiene',
  'health-wellness': 'Health & Wellness',
};

export const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC',
];

export function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

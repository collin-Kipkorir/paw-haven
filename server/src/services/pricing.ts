import { all, get } from '../db.js';
import { AppError, nowIso } from '../utils.js';
import { getSetting, type ShippingMethodConfig } from '../settings.js';

export type FulfillmentMethod = 'home_delivery' | 'local_delivery';

export interface ProductRow {
  id: number;
  slug: string;
  name: string;
  sku: string;
  barcode: string | null;
  species: string;
  category: string;
  subcategory: string;
  brand: string | null;
  supplier_id: number | null;
  description: string;
  images: string;
  cost_cents: number;
  price_cents: number;
  discount_price_cents: number | null;
  low_stock_threshold: number;
  weight_grams: number | null;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  variations: string;
  status: string;
  is_featured: number;
  is_subscription_eligible: number;
  created_at: string;
  updated_at: string;
}

export interface DiscountRow {
  id: number;
  code: string | null;
  name: string;
  type: 'percentage' | 'fixed' | 'free_shipping';
  value: number;
  scope: 'all' | 'category' | 'species' | 'product';
  scope_value: string | null;
  min_subtotal_cents: number;
  starts_at: string | null;
  ends_at: string | null;
  active: number;
  usage_limit: number | null;
  used_count: number;
  created_at: string;
}

export function getUnitPrice(product: Pick<ProductRow, 'price_cents' | 'discount_price_cents'>): number {
  if (product.discount_price_cents !== null && product.discount_price_cents !== undefined && product.discount_price_cents < product.price_cents) {
    return product.discount_price_cents;
  }
  return product.price_cents;
}

function isDiscountActive(d: DiscountRow, now = nowIso()): boolean {
  if (!d.active) return false;
  if (d.starts_at && d.starts_at > now) return false;
  if (d.ends_at && d.ends_at < now) return false;
  if (d.usage_limit !== null && d.used_count >= d.usage_limit) return false;
  return true;
}

function discountMatchesProduct(d: DiscountRow, product: ProductRow): boolean {
  switch (d.scope) {
    case 'all':
      return true;
    case 'category':
      return product.category === d.scope_value;
    case 'species':
      return product.species === d.scope_value;
    case 'product':
      return String(product.id) === String(d.scope_value);
    default:
      return false;
  }
}

function discountAmountFor(d: DiscountRow, baseCents: number): number {
  if (baseCents <= 0) return 0;
  if (d.type === 'percentage') return Math.min(baseCents, Math.round((baseCents * d.value) / 10000));
  if (d.type === 'fixed') return Math.min(baseCents, d.value);
  return 0;
}

export function findTaxRate(state: string | null | undefined, city?: string | null, zip?: string | null): { rate_bps: number; note: string; source: string; verified: boolean } {
  if (!state) return { rate_bps: 0, note: 'No sales tax applied: shipping jurisdiction is incomplete or not configured.', source: 'none', verified: false };
  const st = state.trim().toUpperCase();
  const rows = all<{ id: number; state: string; city: string | null; zip_prefix: string | null; rate_bps: number; source: string | null; verified: number }>(
    'SELECT * FROM tax_rates WHERE active = 1 AND UPPER(state) = ?',
    st,
  );
  const zipClean = (zip || '').replace(/[^0-9]/g, '');
  const cityClean = (city || '').trim().toLowerCase();
  const candidates = rows
    .filter((r) => {
      if (r.zip_prefix) return zipClean.startsWith(r.zip_prefix);
      return true;
    })
    .filter((r) => {
      if (r.city) return r.city.trim().toLowerCase() === cityClean;
      return true;
    })
    .sort((a, b) => {
      const score = (r: typeof a) => (r.zip_prefix ? 4 : 0) + (r.city ? 2 : 0) + (r.verified ? 1 : 0);
      return score(b) - score(a);
    });
  const match = candidates[0];
  if (!match) {
    return { rate_bps: 0, note: 'No sales tax rate is configured for this jurisdiction yet. The store administrator must verify and add the rate.', source: 'none', verified: false };
  }
  const label = match.zip_prefix ? `ZIP prefix ${match.zip_prefix}` : match.city ? match.city : match.state;
  return {
    rate_bps: match.rate_bps,
    note: `Sales tax rate ${(match.rate_bps / 100).toFixed(2)}% configured for ${label}${match.verified ? '' : ' (not marked as verified)'}.`,
    source: match.source || 'store configuration',
    verified: !!match.verified,
  };
}

export function computeTaxCents(taxableCents: number, rateBps: number): number {
  if (taxableCents <= 0 || rateBps <= 0) return 0;
  return Math.round((taxableCents * rateBps) / 10000);
}

export interface ShippingOption {
  method: FulfillmentMethod;
  label: string;
  available: boolean;
  costCents: number;
  etaMinDays: number | null;
  etaMaxDays: number | null;
  note: string;
}

function methodAvailable(method: FulfillmentMethod, cfg: ShippingMethodConfig, address?: { state?: string | null; zip?: string | null; city?: string | null; line1?: string | null }): boolean {
  if (!cfg.enabled) return false;
  if (!address || !address.state || !address.zip) return false;
  if (method === 'home_delivery') return true;
  if (method === 'local_delivery') {
    const zipClean = (address.zip || '').replace(/[^0-9]/g, '');
    const prefixes = cfg.zipPrefixes || [];
    return prefixes.length > 0 && prefixes.some((p) => p && zipClean.startsWith(p));
  }
  return false;
}

const METHOD_LABELS: Record<FulfillmentMethod, string> = {
  home_delivery: 'Home delivery',
  local_delivery: 'Local delivery',
};

export function getShippingOptions(
  discountedSubtotalCents: number,
  address?: { state?: string | null; zip?: string | null; city?: string | null; line1?: string | null },
  hasItems = true,
): ShippingOption[] {
  const shipping = getSetting('shipping');
  return (Object.keys(shipping.methods) as FulfillmentMethod[]).map((method) => {
    const cfg = shipping.methods[method];
    const available = hasItems && methodAvailable(method, cfg, address);
    let costCents = 0;
    let note = cfg.note || '';
    if (method === 'home_delivery' && cfg.enabled) {
      const freeOver = cfg.freeOverCents || 0;
      costCents = freeOver > 0 && discountedSubtotalCents >= freeOver ? 0 : cfg.flatCents || 0;
      if (freeOver > 0 && discountedSubtotalCents >= freeOver) note = 'Free home delivery applied to this order.';
    } else if (method === 'local_delivery' && cfg.enabled) {
      costCents = cfg.flatCents || 0;
    }
    if (!cfg.enabled) note = 'This option is not offered at the moment.';
    else if (!available && hasItems) {
      if (method === 'local_delivery') note = 'Local delivery is not available for this address.';
      else if (method === 'home_delivery') note = 'Enter a US shipping address to see home delivery.';
    }
    return {
      method,
      label: METHOD_LABELS[method],
      available,
      costCents,
      etaMinDays: cfg.etaMinDays ?? null,
      etaMaxDays: cfg.etaMaxDays ?? null,
      note,
    };
  });
}

export interface PricingInput {
  items: { product: ProductRow; quantity: number }[];
  discountCode?: string | null;
  fulfillmentMethod?: FulfillmentMethod | null;
  address?: { state?: string | null; zip?: string | null; city?: string | null; line1?: string | null } | null;
  redeemPointsCents?: number;
  taxAddressState?: string | null;
  taxAddressCity?: string | null;
  taxAddressZip?: string | null;
}

export interface PricedLine {
  product: ProductRow;
  quantity: number;
  unitPriceCents: number;
  lineSubtotalCents: number;
  lineDiscountCents: number;
  lineTotalCents: number;
  automaticDiscountNames: string[];
}

export interface PricingResult {
  items: PricedLine[];
  subtotalCents: number;
  discountCents: number;
  discountCode: string | null;
  discountLabel: string | null;
  discountId: number | null;
  freeShipping: boolean;
  shippingOptions: ShippingOption[];
  fulfillmentMethod: FulfillmentMethod | null;
  shippingCents: number;
  taxCents: number;
  taxRateBps: number;
  taxNote: string;
  loyaltyDiscountCents: number;
  totalCents: number;
}

export function priceCart(input: PricingInput): PricingResult {
  const now = nowIso();
  const activeDiscounts = all<DiscountRow>('SELECT * FROM discounts WHERE active = 1').filter((d) => isDiscountActive(d, now));
  const autoDiscounts = activeDiscounts.filter((d) => !d.code && d.type !== 'free_shipping');

  const subtotalCents = input.items.reduce((sum, it) => sum + getUnitPrice(it.product) * it.quantity, 0);

  let automaticTotal = 0;
  let autoFreeShipping = false;
  const lines: PricedLine[] = input.items.map((it) => {
    const unit = getUnitPrice(it.product);
    const lineSubtotal = unit * it.quantity;
    let best = 0;
    let bestName = '';
    for (const d of autoDiscounts) {
      if (subtotalCents < d.min_subtotal_cents) continue;
      if (!discountMatchesProduct(d, it.product)) continue;
      let amount = discountAmountFor(d, lineSubtotal);
      if (d.type === 'percentage') amount = Math.min(lineSubtotal, Math.round((lineSubtotal * d.value) / 10000));
      if (amount > best) {
        best = amount;
        bestName = d.name;
      }
    }
    automaticTotal += best;
    return {
      product: it.product,
      quantity: it.quantity,
      unitPriceCents: unit,
      lineSubtotalCents: lineSubtotal,
      lineDiscountCents: best,
      lineTotalCents: lineSubtotal - best,
      automaticDiscountNames: bestName ? [bestName] : [],
    };
  });

  // Code discount (one code per order)
  let codeDiscountCents = 0;
  let codeLabel: string | null = null;
  let codeId: number | null = null;
  let codeFreeShipping = false;
  let appliedCode: string | null = null;
  if (input.discountCode && input.discountCode.trim()) {
    const code = input.discountCode.trim();
    const d = get<DiscountRow>('SELECT * FROM discounts WHERE code = ? COLLATE NOCASE', code);
    if (!d) throw new AppError(400, 'This discount code is not valid.', 'INVALID_DISCOUNT_CODE');
    if (!isDiscountActive(d, now)) throw new AppError(400, 'This discount code is not active or has expired.', 'INVALID_DISCOUNT_CODE');
    const subtotalAfterAuto = subtotalCents - automaticTotal;
    if (subtotalAfterAuto < d.min_subtotal_cents) {
      throw new AppError(400, `This code needs a minimum order of $${(d.min_subtotal_cents / 100).toFixed(2)} after other discounts.`, 'DISCOUNT_MINIMUM');
    }
    if (d.type === 'free_shipping') {
      codeFreeShipping = true;
    } else {
      const eligible = lines.filter((l) => discountMatchesProduct(d, l.product));
      const eligibleBase = eligible.reduce((sum, l) => sum + l.lineTotalCents, 0);
      codeDiscountCents = discountAmountFor(d, eligibleBase);
    }
    codeLabel = d.name;
    codeId = d.id;
    appliedCode = d.code;
  }

  // Automatic free shipping promotion (no code) when configured active
  for (const d of activeDiscounts) {
    if (!d.code && d.type === 'free_shipping') {
      if (subtotalCents - automaticTotal >= d.min_subtotal_cents) {
        autoFreeShipping = true;
        codeLabel = codeLabel || d.name;
      }
    }
  }

  const discountCents = Math.min(subtotalCents, automaticTotal + codeDiscountCents);
  const loyaltyDiscountCents = Math.max(0, Math.min(input.redeemPointsCents || 0, subtotalCents - discountCents));
  const discountedMerch = subtotalCents - discountCents - loyaltyDiscountCents;

  const shippingOptions = getShippingOptions(discountedMerch, input.address || undefined, input.items.length > 0);
  const chosen = input.fulfillmentMethod ? shippingOptions.find((o) => o.method === input.fulfillmentMethod) : undefined;
  if (input.fulfillmentMethod && (!chosen || !chosen.available)) {
    throw new AppError(400, 'The selected delivery method is not available for this order.', 'FULFILLMENT_UNAVAILABLE');
  }
  let shippingCents = chosen ? chosen.costCents : 0;
  if (codeFreeShipping || autoFreeShipping) shippingCents = 0;

  const taxState = input.taxAddressState !== undefined ? input.taxAddressState : input.address?.state;
  const taxCity = input.taxAddressCity !== undefined ? input.taxAddressCity : input.address?.city;
  const taxZip = input.taxAddressZip !== undefined ? input.taxAddressZip : input.address?.zip;
  const taxInfo = findTaxRate(taxState, taxCity, taxZip);
  const taxCents = computeTaxCents(discountedMerch, taxInfo.rate_bps);
  const totalCents = Math.max(0, discountedMerch + shippingCents + taxCents);

  return {
    items: lines,
    subtotalCents,
    discountCents,
    discountCode: appliedCode,
    discountLabel: codeLabel,
    discountId: codeId,
    freeShipping: codeFreeShipping || autoFreeShipping,
    shippingOptions,
    fulfillmentMethod: input.fulfillmentMethod ?? null,
    shippingCents,
    taxCents,
    taxRateBps: taxInfo.rate_bps,
    taxNote: taxInfo.note,
    loyaltyDiscountCents,
    totalCents,
  };
}

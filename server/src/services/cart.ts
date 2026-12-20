import { all, get, run } from '../db.js';
import { AppError, nowIso, uuid } from '../utils.js';
import type { DiscountRow, FulfillmentMethod, ProductRow } from './pricing.js';
import { priceCart, type PricingResult } from './pricing.js';
import { getAvailable } from './inventory.js';

export interface CartRow {
  id: string;
  user_id: number | null;
  discount_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface CartItemRow {
  product_id: number;
  quantity: number;
}

export function findCart(userId?: number | null, cartId?: string | null): CartRow | undefined {
  if (userId) {
    const cart = get<CartRow>('SELECT * FROM carts WHERE user_id = ?', userId);
    if (cart) return cart;
    if (cartId) {
      const guestCart = get<CartRow>('SELECT * FROM carts WHERE id = ? AND user_id IS NULL', cartId);
      if (guestCart) return guestCart;
    }
    return undefined;
  }
  if (!cartId) return undefined;
  return get<CartRow>('SELECT * FROM carts WHERE id = ? AND user_id IS NULL', cartId);
}

/** Returns the active cart for the request, creating one when needed. */
export function getOrCreateCart(userId?: number | null, cartId?: string | null): CartRow {
  const existing = findCart(userId, cartId);
  if (existing) return existing;
  const now = nowIso();
  // Guests keep a client-generated cart id so their cart survives page reloads and can be merged at sign-in.
  const id = !userId && cartId && /^[a-zA-Z0-9-]{8,64}$/.test(cartId) ? cartId : uuid();
  // OR IGNORE: two concurrent requests for the same new cart must not fail with a unique-constraint error.
  run('INSERT OR IGNORE INTO carts (id, user_id, created_at, updated_at) VALUES (?, ?, ?, ?)', id, userId ?? null, now, now);
  const created = get<CartRow>('SELECT * FROM carts WHERE id = ?', id);
  if (created) return created;
  throw new AppError(409, 'Could not open your cart. Please try again.', 'CART_CONFLICT');
}

export function getCartItems(cartId: string): CartItemRow[] {
  return all<CartItemRow>('SELECT product_id, quantity FROM cart_items WHERE cart_id = ? ORDER BY id ASC', cartId);
}

export function touchCart(cartId: string): void {
  run('UPDATE carts SET updated_at = ? WHERE id = ?', nowIso(), cartId);
}

export function addCartItem(cartId: string, productId: number, quantity: number): void {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new AppError(400, 'Quantity must be a positive whole number.', 'INVALID_QUANTITY');
  const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', productId);
  if (!product || product.status !== 'active') throw new AppError(404, 'Product not found.', 'NOT_FOUND');
  const available = getAvailable(productId);
  const existing = get<{ quantity: number }>('SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?', cartId, productId);
  const newQty = (existing?.quantity || 0) + quantity;
  if (newQty > available) {
    throw new AppError(409, available <= 0 ? `${product.name} is out of stock.` : `Only ${available} unit(s) of ${product.name} are available.`, 'INSUFFICIENT_STOCK');
  }
  const now = nowIso();
  run(
    `INSERT INTO cart_items (cart_id, product_id, quantity, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(cart_id, product_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at`,
    cartId,
    productId,
    newQty,
    now,
    now,
  );
  touchCart(cartId);
}

export function updateCartItem(cartId: string, productId: number, quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < 0) throw new AppError(400, 'Quantity must be zero or a positive whole number.', 'INVALID_QUANTITY');
  if (quantity === 0) {
    run('DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?', cartId, productId);
    touchCart(cartId);
    return;
  }
  const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', productId);
  if (!product) throw new AppError(404, 'Product not found.', 'NOT_FOUND');
  const available = getAvailable(productId);
  if (quantity > available) {
    throw new AppError(409, available <= 0 ? `${product.name} is out of stock.` : `Only ${available} unit(s) of ${product.name} are available.`, 'INSUFFICIENT_STOCK');
  }
  const existing = get<{ id: number }>('SELECT id FROM cart_items WHERE cart_id = ? AND product_id = ?', cartId, productId);
  if (!existing) throw new AppError(404, 'This item is not in the cart.', 'NOT_FOUND');
  run('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?', quantity, nowIso(), existing.id);
  touchCart(cartId);
}

export function removeCartItem(cartId: string, productId: number): void {
  run('DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?', cartId, productId);
  touchCart(cartId);
}

export function clearCart(cartId: string): void {
  run('DELETE FROM cart_items WHERE cart_id = ?', cartId);
  run('UPDATE carts SET discount_code = NULL, updated_at = ? WHERE id = ?', nowIso(), cartId);
}

export function setCartDiscountCode(cartId: string, code: string | null): void {
  run('UPDATE carts SET discount_code = ?, updated_at = ? WHERE id = ?', code, nowIso(), cartId);
}

/** Moves a guest cart into the user's cart after sign-in. Quantities are clamped to available stock. */
export function mergeGuestCart(guestCartId: string, userId: number): string {
  const guest = get<CartRow>('SELECT * FROM carts WHERE id = ? AND user_id IS NULL', guestCartId);
  const now = nowIso();
  if (!guest) {
    return getOrCreateCart(userId).id;
  }
  let userCart = get<CartRow>('SELECT * FROM carts WHERE user_id = ?', userId);
  if (!userCart) {
    run('UPDATE carts SET user_id = ?, updated_at = ? WHERE id = ?', userId, now, guest.id);
    return guest.id;
  }
  if (userCart.id === guest.id) return userCart.id;
  const guestItems = getCartItems(guest.id);
  for (const item of guestItems) {
    const available = getAvailable(item.product_id);
    const existing = get<{ quantity: number }>('SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?', userCart.id, item.product_id);
    const qty = Math.min(available, (existing?.quantity || 0) + item.quantity);
    if (qty > 0) {
      run(
        `INSERT INTO cart_items (cart_id, product_id, quantity, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(cart_id, product_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at`,
        userCart.id,
        item.product_id,
        qty,
        now,
        now,
      );
    }
  }
  if (!userCart.discount_code && guest.discount_code) {
    run('UPDATE carts SET discount_code = ? WHERE id = ?', guest.discount_code, userCart.id);
  }
  run('DELETE FROM carts WHERE id = ?', guest.id);
  run('UPDATE carts SET updated_at = ? WHERE id = ?', now, userCart.id);
  return userCart.id;
}

export interface CartView {
  cartId: string | null;
  discountCode: string | null;
  lines: {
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
  }[];
  pricing: PricingResult | null;
  itemCount: number;
  message?: string;
}

export function buildCartView(
  cart: CartRow | undefined,
  options?: { fulfillmentMethod?: FulfillmentMethod | null; address?: { state?: string | null; zip?: string | null; city?: string | null; line1?: string | null } | null },
): CartView {
  if (!cart) {
    return { cartId: null, discountCode: null, lines: [], pricing: null, itemCount: 0 };
  }
  const rows = all<ProductRow & { cart_quantity: number }>(
    `SELECT p.*, ci.quantity AS cart_quantity FROM cart_items ci JOIN products p ON p.id = ci.product_id WHERE ci.cart_id = ? ORDER BY ci.id ASC`,
    cart.id,
  );
  const items = rows.map((row) => {
    const { cart_quantity, ...product } = row;
    return { product: product as ProductRow, quantity: cart_quantity };
  });
  let pricing: PricingResult | null = null;
  let message: string | undefined;
  if (items.length > 0) {
    try {
      pricing = priceCart({
        items,
        discountCode: cart.discount_code,
        fulfillmentMethod: options?.fulfillmentMethod ?? null,
        address: options?.address ?? null,
      });
    } catch (err) {
      // A stored code can become invalid (expired, usage limit). Show the cart without it and explain.
      message = err instanceof AppError ? err.message : 'A promotion on this cart could not be applied.';
      pricing = priceCart({
        items,
        discountCode: null,
        fulfillmentMethod: options?.fulfillmentMethod ?? null,
        address: options?.address ?? null,
      });
    }
  }
  const lines = (pricing?.items ?? []).map((l) => ({
    productId: l.product.id,
    slug: l.product.slug,
    name: l.product.name,
    sku: l.product.sku,
    image: parseImages(l.product.images)[0] ?? null,
    quantity: l.quantity,
    unitPriceCents: l.unitPriceCents,
    listPriceCents: l.product.price_cents,
    lineSubtotalCents: l.lineSubtotalCents,
    lineDiscountCents: l.lineDiscountCents,
    lineTotalCents: l.lineTotalCents,
    stockAvailable: getAvailable(l.product.id),
    automaticDiscountNames: l.automaticDiscountNames,
  }));
  return {
    cartId: cart.id,
    discountCode: cart.discount_code,
    lines,
    pricing,
    itemCount: lines.reduce((s, l) => s + l.quantity, 0),
    message,
  };
}

export function parseImages(json: string): string[] {
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function getActiveDiscountByCode(code: string): DiscountRow | undefined {
  return get<DiscountRow>('SELECT * FROM discounts WHERE code = ? COLLATE NOCASE', code.trim());
}

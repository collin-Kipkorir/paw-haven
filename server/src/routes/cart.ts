import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth } from '../auth.js';
import { AppError, intParam, route, validate } from '../utils.js';
import { addCartItem, buildCartView, mergeGuestCart, removeCartItem, setCartDiscountCode, updateCartItem } from '../services/cart.js';
import { priceCart } from '../services/pricing.js';
import { findCart, getCartItems, getOrCreateCart } from '../services/cart.js';
import { get } from '../db.js';
import type { ProductRow } from '../services/pricing.js';
import { resolveCartForRequest, requestCartId } from './helpers.js';

export const cartRouter = Router();

function respondCart(req: Parameters<typeof resolveCartForRequest>[0], res: Parameters<Parameters<typeof route>[0]>[1], status = 200, extra?: Record<string, unknown>) {
  const cart = resolveCartForRequest(req, false);
  const view = buildCartView(cart);
  res.status(status).json({ cartId: view.cartId, cart: view, ...extra });
}

cartRouter.get(
  '/',
  optionalAuth,
  route(async (req, res) => {
    respondCart(req, res);
  }),
);

cartRouter.post(
  '/items',
  optionalAuth,
  route(async (req, res) => {
    const data = validate(z.object({ productId: z.coerce.number().int().positive(), quantity: z.coerce.number().int().min(1).max(99).default(1) }), req.body);
    const cart = getOrCreateCart(req.user?.id ?? null, requestCartId(req));
    addCartItem(cart.id, data.productId, data.quantity);
    respondCart(req, res, 201, { cartId: cart.id });
  }),
);

cartRouter.patch(
  '/items/:productId',
  optionalAuth,
  route(async (req, res) => {
    const productId = intParam(req.params.productId, 'productId');
    const data = validate(z.object({ quantity: z.coerce.number().int().min(0).max(99) }), req.body);
    const cart = resolveCartForRequest(req, false);
    if (!cart) throw new AppError(404, 'Your cart is empty.', 'NOT_FOUND');
    updateCartItem(cart.id, productId, data.quantity);
    respondCart(req, res);
  }),
);

cartRouter.delete(
  '/items/:productId',
  optionalAuth,
  route(async (req, res) => {
    const productId = intParam(req.params.productId, 'productId');
    const cart = resolveCartForRequest(req, false);
    if (!cart) throw new AppError(404, 'Your cart is empty.', 'NOT_FOUND');
    removeCartItem(cart.id, productId);
    respondCart(req, res);
  }),
);

cartRouter.delete(
  '/',
  optionalAuth,
  route(async (req, res) => {
    const cart = resolveCartForRequest(req, false);
    if (cart) {
      const { clearCart } = await import('../services/cart.js');
      clearCart(cart.id);
    }
    respondCart(req, res);
  }),
);

cartRouter.post(
  '/discount',
  optionalAuth,
  route(async (req, res) => {
    const data = validate(z.object({ code: z.string().trim().max(60).optional().nullable() }), req.body);
    const cart = getOrCreateCart(req.user?.id ?? null, requestCartId(req));
    const code = data.code?.trim() || null;
    if (code) {
      // Validate against the current cart before saving it.
      const rows = getCartItems(cart.id);
      if (rows.length === 0) throw new AppError(400, 'Add items to your cart before applying a discount code.', 'EMPTY_CART');
      const items = rows
        .map((r) => ({ quantity: r.quantity, product: get<ProductRow>('SELECT * FROM products WHERE id = ?', r.product_id) }))
        .filter((x): x is { quantity: number; product: ProductRow } => !!x.product);
      priceCart({ items, discountCode: code });
    }
    setCartDiscountCode(cart.id, code);
    const updated = findCart(req.user?.id ?? null, requestCartId(req))!;
    res.json({ cartId: updated.id, cart: buildCartView(updated), message: code ? 'Discount code applied.' : 'Discount code removed.' });
  }),
);

cartRouter.post(
  '/merge',
  requireAuth,
  route(async (req, res) => {
    const data = validate(z.object({ cartId: z.string().min(8).max(64).nullable().optional() }), req.body);
    const guestId = data.cartId || requestCartId(req);
    let resultCartId: string;
    if (guestId) {
      resultCartId = mergeGuestCart(guestId, req.user!.id);
    } else {
      resultCartId = getOrCreateCart(req.user!.id).id;
    }
    const cart = findCart(req.user!.id, resultCartId)!;
    res.json({ cartId: cart.id, cart: buildCartView(cart) });
  }),
);

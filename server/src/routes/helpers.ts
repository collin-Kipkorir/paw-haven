import type { Request } from 'express';
import type { Role } from '../auth.js';
import type { UserRow } from '../auth.js';
import { get } from '../db.js';
import { AppError } from '../utils.js';
import { buildCartView, findCart, getOrCreateCart, type CartRow, type CartView } from '../services/cart.js';
import type { FulfillmentMethod } from '../services/pricing.js';

export function requestCartId(req: Request): string | null {
  const raw = req.headers['x-cart-id'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^[a-zA-Z0-9-]{8,64}$/.test(trimmed) ? trimmed : null;
}

export function resolveCartForRequest(req: Request, create: boolean): CartRow | undefined {
  const cartId = requestCartId(req);
  const userId = req.user?.id ?? null;
  if (create) return getOrCreateCart(userId, cartId);
  return findCart(userId, cartId);
}

export function buildPricingQuote(req: Request) {
  const cart = resolveCartForRequest(req, false);
  return { cart, view: buildCartView(cart) };
}

export function assertStaff(user: { role: Role } | undefined): void {
  if (!user || user.role === 'customer') throw new AppError(403, 'Staff access is required.', 'FORBIDDEN');
}

export function assertManager(user: { role: Role } | undefined): void {
  if (!user || !['manager', 'admin'].includes(user.role)) throw new AppError(403, 'Manager or administrator access is required.', 'FORBIDDEN');
}

/** Customers can access their own orders. Staff can access all. Guests can access with the order email. */
export function assertOrderAccess(order: { user_id: number | null; customer_email: string }, req: Request): void {
  const user = req.user;
  if (user && user.role !== 'customer') return;
  if (user && order.user_id === user.id) return;
  const headerEmail = req.headers['x-order-email'];
  const queryEmail = typeof req.query.email === 'string' ? req.query.email : '';
  const email = ((Array.isArray(headerEmail) ? headerEmail[0] : headerEmail) || queryEmail || '').trim().toLowerCase();
  if (email && order.customer_email.toLowerCase() === email) return;
  if (!user && !email) {
    throw new AppError(401, 'Enter the email address used for this order to view it.', 'ORDER_EMAIL_REQUIRED');
  }
  throw new AppError(403, 'You do not have permission to view this order.', 'FORBIDDEN');
}

export function getUserByEmail(email: string): UserRow | undefined {
  return get<UserRow>('SELECT * FROM users WHERE email = ? COLLATE NOCASE', email.trim());
}

export type { CartView, FulfillmentMethod };

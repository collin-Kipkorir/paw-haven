import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth } from '../auth.js';
import { US_STATES } from '../constants.js';
import { getSetting } from '../settings.js';
import { AppError, clientIp, rateLimit, route, validate } from '../utils.js';
import { buildCartView, findCart } from '../services/cart.js';
import {
  cancelOrder,
  createOnlineOrder,
  getOrderByNumber,
  retryStripeCheckout,
  serializeOrder,
  verifyPaymentWithStripe,
} from '../services/orders.js';
import { assertOrderAccess, requestCartId } from './helpers.js';
import { get } from '../db.js';
import type { UserRow } from '../auth.js';

export const ordersRouter = Router();

const stateEnum = z.enum(US_STATES as [string, ...string[]], { errorMap: () => ({ message: 'Select a valid US state.' }) });

export const addressSchema = z.object({
  line1: z.string().trim().min(3, 'Street address is required.').max(120),
  line2: z.string().trim().max(120).optional().nullable(),
  city: z.string().trim().min(2, 'City is required.').max(80),
  state: stateEnum,
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, 'Enter a valid US ZIP code (5 digits or ZIP+4).'),
});

const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 20, key: (req) => `${clientIp(req)}`, message: 'Too many checkout attempts. Please wait a few minutes and try again.' });

ordersRouter.post(
  '/checkout/quote',
  optionalAuth,
  route(async (req, res) => {
    const data = validate(
      z.object({
        fulfillmentMethod: z.enum(['home_delivery', 'local_delivery']).nullable().optional(),
        address: addressSchema.partial().optional().nullable(),
        discountCode: z.string().trim().max(60).optional().nullable(),
      }),
      req.body ?? {},
    );
    const cart = findCart(req.user?.id ?? null, requestCartId(req));
    if (!cart) throw new AppError(400, 'Your cart is empty.', 'EMPTY_CART');
    const { setCartDiscountCode } = await import('../services/cart.js');
    if (data.discountCode !== undefined) {
      const code = data.discountCode?.trim() || null;
      setCartDiscountCode(cart.id, code);
    }
    const fresh = findCart(req.user?.id ?? null, requestCartId(req))!;
    let view;
    try {
      view = buildCartView(fresh, {
        fulfillmentMethod: data.fulfillmentMethod ?? null,
        address: data.address ? { state: data.address.state, zip: data.address.zip, city: data.address.city, line1: data.address.line1 } : null,
      });
    } catch (err) {
      if (err instanceof AppError && err.code === 'FULFILLMENT_UNAVAILABLE') {
        // Return the cart with all available options so the UI can explain the problem.
        view = buildCartView(fresh, { address: data.address ? { state: data.address.state, zip: data.address.zip, city: data.address.city, line1: data.address.line1 } : null });
        view.message = err.message;
      } else {
        throw err;
      }
    }
    const loyalty = getSetting('loyalty');
    const user = req.user ? get<UserRow>('SELECT * FROM users WHERE id = ?', req.user.id) : undefined;
    const base = view.pricing;
    const maxUsefulCents = base ? Math.max(0, base.subtotalCents - base.discountCents) : 0;
    const maxRedeemPoints = loyalty.redeemPointsPerDollar > 0 ? Math.floor((maxUsefulCents * loyalty.redeemPointsPerDollar) / 100) : 0;
    const points = user?.loyalty_points ?? 0;
    res.json({
      cart: view,
      loyalty: {
        enabled: loyalty.enabled,
        points,
        redeemPointsPerDollar: loyalty.redeemPointsPerDollar,
        minRedeemPoints: loyalty.minRedeemPoints,
        maxRedeemPoints: Math.min(points, maxRedeemPoints),
        expiryDays: loyalty.expiryDays,
      },
    });
  }),
);

ordersRouter.post(
  '/',
  orderLimiter,
  optionalAuth,
  route(async (req, res) => {
    const data = validate(
      z.object({
        contact: z.object({
          name: z.string().trim().min(1, 'Full name is required.').max(120),
          email: z.string().trim().email('Enter a valid email address.').max(254),
          phone: z.string().trim().min(7, 'Phone number is required.').max(30).regex(/^[0-9+()\-.\s]+$/, 'Enter a valid phone number.'),
        }),
        fulfillmentMethod: z.enum(['home_delivery', 'local_delivery']),
        address: addressSchema.optional().nullable(),
        deliveryInstructions: z.string().trim().max(500).optional().nullable(),
        redeemPoints: z.coerce.number().int().min(0).max(10000000).optional(),
      }),
      req.body,
    );
    if (!data.address) {
      throw new AppError(400, 'A shipping address is required for delivery orders.', 'ADDRESS_REQUIRED');
    }
    const result = await createOnlineOrder({
      userId: req.user?.id ?? null,
      cartId: requestCartId(req),
      contact: data.contact,
      fulfillmentMethod: data.fulfillmentMethod,
      address: data.address ?? null,
      deliveryInstructions: data.deliveryInstructions ?? null,
      redeemPoints: data.redeemPoints ?? 0,
    });
    res.status(201).json(result);
  }),
);

ordersRouter.get(
  '/:orderNumber',
  optionalAuth,
  route(async (req, res) => {
    const order = getOrderByNumber(String(req.params.orderNumber));
    if (!order) throw new AppError(404, 'Order not found. Check the order number and try again.', 'NOT_FOUND');
    assertOrderAccess(order, req);
    const view = serializeOrder(order);
    const privileged = !!req.user && (req.user.role !== 'customer' || order.user_id === req.user.id);
    if (!privileged) {
      view.events = view.events.filter((e) => e.visibleToCustomer);
      for (const e of view.events) e.by = null;
    }
    res.json({ order: view, paymentNote: order.payment_status === 'unpaid' ? 'This order is waiting for payment confirmation.' : null });
  }),
);

ordersRouter.post(
  '/:orderNumber/verify-payment',
  optionalAuth,
  route(async (req, res) => {
    const order = getOrderByNumber(String(req.params.orderNumber));
    if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
    assertOrderAccess(order, req);
    const result = await verifyPaymentWithStripe(order.order_number);
    res.json(result);
  }),
);

ordersRouter.post(
  '/:orderNumber/pay',
  requireAuth,
  route(async (req, res) => {
    const order = getOrderByNumber(String(req.params.orderNumber));
    if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
    if (order.user_id !== req.user!.id) throw new AppError(403, 'You do not have permission to pay for this order.', 'FORBIDDEN');
    const result = await retryStripeCheckout(order.order_number, req.user!.id);
    res.json(result);
  }),
);

ordersRouter.post(
  '/:orderNumber/cancel',
  requireAuth,
  route(async (req, res) => {
    const order = await cancelOrder(String(req.params.orderNumber), { id: req.user!.id, role: req.user!.role });
    res.json({ order });
  }),
);

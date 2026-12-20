import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, tx } from '../db.js';
import { optionalAuth, requireAuth, type UserRow } from '../auth.js';
import { AppError, clientIp, intParam, nowIso, rateLimit, route, validate } from '../utils.js';
import { getSetting } from '../settings.js';
import { buildCartView, addCartItem, getOrCreateCart } from '../services/cart.js';
import { serializeOrder, getOrderByNumber, getOrderItems, type OrderRow } from '../services/orders.js';
import { getRecommendations } from '../services/recommendations.js';
import { buildEmail, sendEmail } from '../services/email.js';
import { parseImages } from '../services/cart.js';
import { getUnitPrice, type ProductRow } from '../services/pricing.js';
import { getAvailable, MAIN_BRANCH_ID } from '../services/inventory.js';
import { assertOrderAccess, resolveCartForRequest } from './helpers.js';
import { addressSchema } from './orders.js';
import { SPECIES_LABELS } from '../constants.js';
import { randomToken } from '../utils.js';

export const accountRouter = Router();
export const supportRouter = Router();

function photoUrlSchema() {
  return z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === '' || v.startsWith('https://') || v.startsWith('/images/'), 'Photo URL must start with https:// or /images/.')
    .optional()
    .nullable();
}

// ---------------------------------------------------------------- account overview
accountRouter.get(
  '/overview',
  requireAuth,
  route(async (req, res) => {
    const user = get<UserRow>('SELECT * FROM users WHERE id = ?', req.user!.id)!;
    const orders = all<OrderRow>('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC', user.id);
    const pets = all<{ id: number }>('SELECT id FROM pets WHERE user_id = ?', user.id);
    const wishlistCount = get<{ n: number }>('SELECT COUNT(*) AS n FROM wishlist WHERE user_id = ?', user.id)!.n;
    const activeSubs = get<{ n: number }>('SELECT COUNT(*) AS n FROM subscriptions WHERE user_id = ? AND status = ?', user.id, 'active')!.n;
    const openTickets = get<{ n: number }>('SELECT COUNT(*) AS n FROM support_tickets WHERE user_id = ? AND status IN (\'open\',\'pending\')', user.id)!.n;
    const loyalty = getSetting('loyalty');
    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        emailVerified: !!user.email_verified,
        loyaltyPoints: user.loyalty_points,
        notificationPrefs: JSON.parse(user.notification_prefs || '{}'),
        createdAt: user.created_at,
      },
      stats: {
        orders: orders.length,
        pets: pets.length,
        wishlist: wishlistCount,
        activeSubscriptions: activeSubs,
        openTickets,
      },
      loyalty: { enabled: loyalty.enabled, points: user.loyalty_points, earnPointsPerDollar: loyalty.earnPointsPerDollar, redeemPointsPerDollar: loyalty.redeemPointsPerDollar, minRedeemPoints: loyalty.minRedeemPoints, expiryDays: loyalty.expiryDays },
      recentOrders: orders.slice(0, 5).map((o) => ({
        orderNumber: o.order_number,
        status: o.status,
        paymentStatus: o.payment_status,
        totalCents: o.total_cents,
        createdAt: o.created_at,
      })),
    });
  }),
);

// ---------------------------------------------------------------- addresses
const addressBody = addressSchema.extend({
  label: z.string().trim().min(1).max(40).default('Home'),
  fullName: z.string().trim().min(1, 'Full name is required.').max(120),
  phone: z.string().trim().max(30).regex(/^[0-9+()\-.\s]*$/, 'Enter a valid phone number.').optional().nullable(),
  isDefault: z.boolean().optional(),
});

accountRouter.get(
  '/addresses',
  requireAuth,
  route(async (req, res) => {
    const rows = all<Record<string, unknown>>('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', req.user!.id);
    res.json({ addresses: rows });
  }),
);

accountRouter.post(
  '/addresses',
  requireAuth,
  route(async (req, res) => {
    const data = validate(addressBody, req.body);
    const now = nowIso();
    const id = tx(() => {
      const count = get<{ n: number }>('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?', req.user!.id)!.n;
      const makeDefault = data.isDefault || count === 0;
      if (makeDefault) run('UPDATE addresses SET is_default = 0 WHERE user_id = ?', req.user!.id);
      const ins = run(
        `INSERT INTO addresses (user_id, label, full_name, phone, line1, line2, city, state, zip, is_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        req.user!.id,
        data.label,
        data.fullName,
        data.phone || null,
        data.line1,
        data.line2 || null,
        data.city,
        data.state,
        data.zip,
        makeDefault ? 1 : 0,
        now,
        now,
      );
      return ins.lastInsertRowid;
    });
    res.status(201).json({ address: get('SELECT * FROM addresses WHERE id = ? AND user_id = ?', id, req.user!.id) });
  }),
);

accountRouter.patch(
  '/addresses/:id',
  requireAuth,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<{ id: number }>('SELECT id FROM addresses WHERE id = ? AND user_id = ?', id, req.user!.id);
    if (!existing) throw new AppError(404, 'Address not found.', 'NOT_FOUND');
    const data = validate(addressBody.partial(), req.body);
    const now = nowIso();
    tx(() => {
      if (data.isDefault) run('UPDATE addresses SET is_default = 0 WHERE user_id = ?', req.user!.id);
      run(
        `UPDATE addresses SET label = COALESCE(?, label), full_name = COALESCE(?, full_name), phone = COALESCE(?, phone), line1 = COALESCE(?, line1),
          line2 = COALESCE(?, line2), city = COALESCE(?, city), state = COALESCE(?, state), zip = COALESCE(?, zip),
          is_default = CASE WHEN ? IS NOT NULL THEN ? ELSE is_default END, updated_at = ? WHERE id = ? AND user_id = ?`,
        data.label ?? null,
        data.fullName ?? null,
        data.phone ?? null,
        data.line1 ?? null,
        data.line2 ?? null,
        data.city ?? null,
        data.state ?? null,
        data.zip ?? null,
        data.isDefault === undefined ? null : data.isDefault ? 1 : 0,
        data.isDefault ? 1 : 0,
        now,
        id,
        req.user!.id,
      );
      if (data.isDefault) {
        const remainingDefault = get<{ n: number }>('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ? AND is_default = 1', req.user!.id)!.n;
        if (remainingDefault === 0) throw new AppError(400, 'Keep at least one default address.', 'INVALID_ADDRESS');
      }
    });
    res.json({ address: get('SELECT * FROM addresses WHERE id = ?', id) });
  }),
);

accountRouter.delete(
  '/addresses/:id',
  requireAuth,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<{ id: number; is_default: number }>('SELECT id, is_default FROM addresses WHERE id = ? AND user_id = ?', id, req.user!.id);
    if (!existing) throw new AppError(404, 'Address not found.', 'NOT_FOUND');
    tx(() => {
      run('DELETE FROM addresses WHERE id = ? AND user_id = ?', id, req.user!.id);
      if (existing.is_default) {
        const next = get<{ id: number }>('SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1', req.user!.id);
        if (next) run('UPDATE addresses SET is_default = 1 WHERE id = ?', next.id);
      }
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------- wishlist
accountRouter.get(
  '/wishlist',
  requireAuth,
  route(async (req, res) => {
    const rows = all<ProductRow & { added_at: string }>(
      `SELECT p.*, w.created_at AS added_at FROM wishlist w JOIN products p ON p.id = w.product_id WHERE w.user_id = ? ORDER BY w.created_at DESC`,
      req.user!.id,
    );
    res.json({
      items: rows.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        image: parseImages(p.images)[0] ?? null,
        priceCents: getUnitPrice(p),
        listPriceCents: p.price_cents,
        species: p.species,
        speciesName: SPECIES_LABELS[p.species] || p.species,
        stockAvailable: getAvailable(p.id),
        inStock: p.status === 'active' && getAvailable(p.id) > 0,
        addedAt: p.added_at,
      })),
    });
  }),
);

accountRouter.post(
  '/wishlist',
  requireAuth,
  route(async (req, res) => {
    const data = validate(z.object({ productId: z.coerce.number().int().positive() }), req.body);
    const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', data.productId);
    if (!product || product.status !== 'active') throw new AppError(404, 'Product not found.', 'NOT_FOUND');
    run('INSERT OR IGNORE INTO wishlist (user_id, product_id, created_at) VALUES (?, ?, ?)', req.user!.id, product.id, nowIso());
    res.status(201).json({ ok: true });
  }),
);

accountRouter.delete(
  '/wishlist/:productId',
  requireAuth,
  route(async (req, res) => {
    const productId = intParam(req.params.productId, 'productId');
    run('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?', req.user!.id, productId);
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------- pets
const petBody = z.object({
  name: z.string().trim().min(1, 'Pet name is required.').max(60),
  species: z.enum(['dogs', 'cats', 'birds', 'fish', 'small-pets'], { errorMap: () => ({ message: 'Choose a pet category.' }) }),
  breed: z.string().trim().max(80).optional().nullable(),
  birthDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD.')
    .refine((v) => !Number.isNaN(new Date(v).getTime()) && new Date(v).getTime() <= Date.now(), 'Date of birth cannot be in the future.')
    .optional()
    .nullable()
    .or(z.literal('')),
  gender: z.enum(['male', 'female', 'unknown']).optional().nullable(),
  photoUrl: photoUrlSchema(),
  foodPreferences: z.string().trim().max(500).optional().nullable(),
  productPreferences: z.string().trim().max(500).optional().nullable(),
});

accountRouter.get(
  '/pets',
  requireAuth,
  route(async (req, res) => {
    const pets = all<Record<string, unknown>>('SELECT * FROM pets WHERE user_id = ? ORDER BY id DESC', req.user!.id);
    res.json({ pets: pets.map(serializePet) });
  }),
);

accountRouter.post(
  '/pets',
  requireAuth,
  route(async (req, res) => {
    const data = validate(petBody, req.body);
    const now = nowIso();
    const ins = run(
      `INSERT INTO pets (user_id, name, species, breed, birth_date, gender, photo_url, food_preferences, product_preferences, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      req.user!.id,
      data.name,
      data.species,
      data.breed || null,
      data.birthDate || null,
      data.gender || null,
      data.photoUrl || null,
      data.foodPreferences || null,
      data.productPreferences || null,
      now,
      now,
    );
    res.status(201).json({ pet: serializePet(get('SELECT * FROM pets WHERE id = ?', ins.lastInsertRowid)) });
  }),
);

accountRouter.patch(
  '/pets/:id',
  requireAuth,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<{ id: number }>('SELECT id FROM pets WHERE id = ? AND user_id = ?', id, req.user!.id);
    if (!existing) throw new AppError(404, 'Pet profile not found.', 'NOT_FOUND');
    const data = validate(petBody.partial(), req.body);
    const cur = get<Record<string, unknown>>('SELECT * FROM pets WHERE id = ? AND user_id = ?', id, req.user!.id)!;
    const pick = <T>(next: T | undefined | null, previous: unknown): T | null => (next === undefined ? ((previous as T | null) ?? null) : next || null);
    run(
      `UPDATE pets SET name = ?, species = ?, breed = ?, birth_date = ?, gender = ?, photo_url = ?, food_preferences = ?, product_preferences = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      data.name ?? cur.name,
      data.species ?? cur.species,
      pick(data.breed, cur.breed),
      pick(data.birthDate, cur.birth_date),
      pick(data.gender, cur.gender),
      pick(data.photoUrl, cur.photo_url),
      pick(data.foodPreferences, cur.food_preferences),
      pick(data.productPreferences, cur.product_preferences),
      nowIso(),
      id,
      req.user!.id,
    );
    res.json({ pet: serializePet(get('SELECT * FROM pets WHERE id = ?', id)) });
  }),
);

accountRouter.delete(
  '/pets/:id',
  requireAuth,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const res1 = run('DELETE FROM pets WHERE id = ? AND user_id = ?', id, req.user!.id);
    if (res1.changes === 0) throw new AppError(404, 'Pet profile not found.', 'NOT_FOUND');
    res.json({ ok: true });
  }),
);

function serializePet(p: unknown) {
  const row = p as Record<string, unknown>;
  return {
    id: row.id,
    name: row.name,
    species: row.species,
    speciesName: SPECIES_LABELS[String(row.species)] || row.species,
    breed: row.breed,
    birthDate: row.birth_date,
    gender: row.gender,
    photoUrl: row.photo_url,
    foodPreferences: row.food_preferences,
    productPreferences: row.product_preferences,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------- my orders, tracking, returns
accountRouter.get(
  '/orders',
  requireAuth,
  route(async (req, res) => {
    const orders = all<OrderRow>('SELECT * FROM orders WHERE user_id = ? AND channel = \'online\' ORDER BY id DESC LIMIT 100', req.user!.id);
    res.json({
      orders: orders.map((o) => ({
        orderNumber: o.order_number,
        status: o.status,
        paymentStatus: o.payment_status,
        fulfillmentMethod: o.fulfillment_method,
        totalCents: o.total_cents,
        itemCount: getOrderItems(o.id).reduce((s, i) => s + i.quantity, 0),
        createdAt: o.created_at,
        paidAt: o.paid_at,
      })),
    });
  }),
);

accountRouter.get(
  '/orders/:orderNumber',
  requireAuth,
  route(async (req, res) => {
    const order = getOrderByNumber(String(req.params.orderNumber));
    if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
    if (order.user_id !== req.user!.id && req.user!.role === 'customer') throw new AppError(403, 'You do not have permission to view this order.', 'FORBIDDEN');
    res.json({ order: serializeOrder(order) });
  }),
);

accountRouter.get(
  '/returns',
  requireAuth,
  route(async (req, res) => {
    const rows = all<Record<string, unknown>>(
      `SELECT r.*, o.order_number FROM return_requests r JOIN orders o ON o.id = r.order_id WHERE r.user_id = ? ORDER BY r.id DESC`,
      req.user!.id,
    );
    res.json({
      returns: rows.map((r) => ({ id: r.id, orderNumber: r.order_number, reason: r.reason, status: r.status, staffNote: r.staff_note, createdAt: r.created_at, updatedAt: r.updated_at })),
    });
  }),
);

accountRouter.post(
  '/returns',
  requireAuth,
  route(async (req, res) => {
    const data = validate(
      z.object({
        orderNumber: z.string().trim().min(3).max(40),
        reason: z.string().trim().min(10, 'Describe the reason in at least 10 characters.').max(1000),
      }),
      req.body,
    );
    const order = getOrderByNumber(data.orderNumber);
    if (!order || order.user_id !== req.user!.id) throw new AppError(404, 'Order not found in your account.', 'NOT_FOUND');
    if (order.status !== 'delivered') throw new AppError(400, 'You can request a return after the order is marked as delivered.', 'INVALID_STATE');
    const deliveredAt = order.delivered_at ? new Date(order.delivered_at).getTime() : 0;
    if (Date.now() - deliveredAt > 30 * 24 * 60 * 60 * 1000) {
      throw new AppError(400, 'The 30-day return window for this order has passed.', 'RETURN_WINDOW_CLOSED');
    }
    const dup = get<{ id: number }>('SELECT id FROM return_requests WHERE order_id = ? AND status IN (\'requested\',\'approved\',\'received\')', order.id);
    if (dup) throw new AppError(409, 'A return request is already open for this order.', 'DUPLICATE_RETURN');
    const ins = run('INSERT INTO return_requests (order_id, user_id, reason, status, created_at, updated_at) VALUES (?, ?, ?, \'requested\', ?, ?)', order.id, req.user!.id, data.reason, nowIso(), nowIso());
    const store = getSetting('store');
    if (store.email) {
      void sendEmail({
        to: store.email,
        subject: `New return request for ${order.order_number}`,
        body: `Return request #${ins.lastInsertRowid} for order ${order.order_number}.\nReason: ${data.reason}`,
        template: 'return_request_staff',
      });
    }
    res.status(201).json({ ok: true, id: ins.lastInsertRowid, message: 'Your return request was submitted. The store team will review it.' });
  }),
);

// ---------------------------------------------------------------- loyalty
accountRouter.get(
  '/loyalty',
  requireAuth,
  route(async (req, res) => {
    const user = get<UserRow>('SELECT * FROM users WHERE id = ?', req.user!.id)!;
    const loyalty = getSetting('loyalty');
    const txns = all<Record<string, unknown>>(
      `SELECT t.id, t.points, t.type, t.note, t.created_at, o.order_number FROM loyalty_transactions t LEFT JOIN orders o ON o.id = t.order_id WHERE t.user_id = ? ORDER BY t.id DESC LIMIT 100`,
      req.user!.id,
    );
    res.json({
      points: user.loyalty_points,
      terms: {
        enabled: loyalty.enabled,
        earnPointsPerDollar: loyalty.earnPointsPerDollar,
        redeemPointsPerDollar: loyalty.redeemPointsPerDollar,
        minRedeemPoints: loyalty.minRedeemPoints,
        expiryDays: loyalty.expiryDays,
      },
      transactions: txns.map((t) => ({ id: t.id, points: t.points, type: t.type, note: t.note, orderNumber: t.order_number, createdAt: t.created_at })),
    });
  }),
);

// ---------------------------------------------------------------- subscriptions
accountRouter.get(
  '/subscriptions',
  requireAuth,
  route(async (req, res) => {
    const rows = all<Record<string, unknown>>(
      `SELECT s.*, p.name, p.slug, p.images, COALESCE(p.discount_price_cents, p.price_cents) AS price_cents FROM subscriptions s JOIN products p ON p.id = s.product_id WHERE s.user_id = ? ORDER BY s.id DESC`,
      req.user!.id,
    );
    res.json({
      subscriptions: rows.map((s) => ({
        id: s.id,
        productId: s.product_id,
        name: s.name,
        slug: s.slug,
        image: parseImages(String(s.images))[0] ?? null,
        quantity: s.quantity,
        frequency: s.frequency,
        status: s.status,
        nextRenewalAt: s.next_renewal_at,
        priceCents: s.price_cents,
        lastChargedAt: s.last_charged_at,
        lastOrderId: s.last_order_id,
        createdAt: s.created_at,
      })),
      renewalNote: 'Renewals are reminder-based: each renewal date we send a reminder so you can reorder in one click. No automatic charge is made without your payment authorization.',
    });
  }),
);

accountRouter.post(
  '/subscriptions',
  requireAuth,
  route(async (req, res) => {
    const data = validate(
      z.object({
        productId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().int().min(1).max(20).default(1),
        frequency: z.enum(['weekly', 'biweekly', 'monthly']),
      }),
      req.body,
    );
    const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', data.productId);
    if (!product || product.status !== 'active' || !product.is_subscription_eligible) {
      throw new AppError(400, 'This product is not available for recurring orders.', 'NOT_ELIGIBLE');
    }
    const days = data.frequency === 'weekly' ? 7 : data.frequency === 'biweekly' ? 14 : 30;
    const now = new Date();
    const next = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
    const ins = run(
      `INSERT INTO subscriptions (user_id, product_id, quantity, frequency, status, next_renewal_at, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`,
      req.user!.id,
      data.productId,
      data.quantity,
      data.frequency,
      next,
      now.toISOString(),
      now.toISOString(),
    );
    res.status(201).json({ ok: true, id: ins.lastInsertRowid, nextRenewalAt: next });
  }),
);

accountRouter.patch(
  '/subscriptions/:id',
  requireAuth,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const data = validate(z.object({ action: z.enum(['pause', 'resume', 'cancel', 'update']), quantity: z.coerce.number().int().min(1).max(20).optional(), frequency: z.enum(['weekly', 'biweekly', 'monthly']).optional() }), req.body);
    const sub = get<{ id: number; status: string; frequency: string }>('SELECT id, status, frequency FROM subscriptions WHERE id = ? AND user_id = ?', id, req.user!.id);
    if (!sub) throw new AppError(404, 'Subscription not found.', 'NOT_FOUND');
    const now = nowIso();
    if (data.action === 'pause') {
      if (sub.status !== 'active') throw new AppError(400, 'Only active subscriptions can be paused.', 'INVALID_STATE');
      run(`UPDATE subscriptions SET status = 'paused', updated_at = ? WHERE id = ?`, now, id);
    } else if (data.action === 'resume') {
      if (sub.status !== 'paused') throw new AppError(400, 'Only paused subscriptions can be resumed.', 'INVALID_STATE');
      const days = sub.frequency === 'weekly' ? 7 : sub.frequency === 'biweekly' ? 14 : 30;
      const next = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      run(`UPDATE subscriptions SET status = 'active', next_renewal_at = ?, updated_at = ? WHERE id = ?`, next, now, id);
    } else if (data.action === 'cancel') {
      if (sub.status === 'cancelled') throw new AppError(400, 'This subscription is already cancelled.', 'INVALID_STATE');
      run(`UPDATE subscriptions SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?`, now, now, id);
    } else {
      if (sub.status === 'cancelled') throw new AppError(400, 'Cancelled subscriptions cannot be changed.', 'INVALID_STATE');
      if (data.frequency) {
        const days = data.frequency === 'weekly' ? 7 : data.frequency === 'biweekly' ? 14 : 30;
        const next = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
        run('UPDATE subscriptions SET frequency = ?, next_renewal_at = ?, updated_at = ? WHERE id = ?', data.frequency, next, now, id);
      }
      if (data.quantity) run('UPDATE subscriptions SET quantity = ?, updated_at = ? WHERE id = ?', data.quantity, now, id);
    }
    res.json({ ok: true, subscription: get('SELECT * FROM subscriptions WHERE id = ?', id) });
  }),
);

/** Adds the subscription items to the user's cart so they can check out with a fresh payment authorization. */
accountRouter.post(
  '/subscriptions/:id/renew',
  requireAuth,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const sub = get<{ id: number; product_id: number; quantity: number; status: string }>('SELECT * FROM subscriptions WHERE id = ? AND user_id = ?', id, req.user!.id);
    if (!sub) throw new AppError(404, 'Subscription not found.', 'NOT_FOUND');
    if (sub.status !== 'active') throw new AppError(400, 'Only active subscriptions can be renewed.', 'INVALID_STATE');
    const cart = getOrCreateCart(req.user!.id);
    addCartItem(cart.id, sub.product_id, sub.quantity);
    const freq = get<{ frequency: string }>('SELECT frequency FROM subscriptions WHERE id = ?', id)?.frequency;
    const days = freq === 'weekly' ? 7 : freq === 'biweekly' ? 14 : 30;
    run(`UPDATE subscriptions SET next_renewal_at = ?, updated_at = ? WHERE id = ?`, new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(), nowIso(), id);
    res.json({ cartId: cart.id, cart: buildCartView(cart), message: 'Items were added to your cart. Complete checkout to authorize the next renewal payment.' });
  }),
);

// ---------------------------------------------------------------- support tickets
const ticketLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: (req) => clientIp(req), message: 'Too many support requests. Please wait a few minutes.' });

supportRouter.post(
  '/tickets',
  ticketLimiter,
  optionalAuth,
  route(async (req, res) => {
    const data = validate(
      z.object({
        name: z.string().trim().min(1, 'Name is required.').max(120),
        email: z.string().trim().email('Enter a valid email address.').max(254),
        type: z.enum(['contact', 'order', 'product', 'returns']),
        orderNumber: z.string().trim().max(40).optional().nullable(),
        subject: z.string().trim().min(3, 'Add a subject.').max(160),
        message: z.string().trim().min(10, 'Add a message of at least 10 characters.').max(4000),
      }),
      req.body,
    );
    if (data.orderNumber) {
      const order = getOrderByNumber(data.orderNumber);
      if (!order) throw new AppError(400, 'No order matches that order number.', 'INVALID_ORDER');
    }
    const now = nowIso();
    const ticketId = tx(() => {
      const ins = run(
        `INSERT INTO support_tickets (ticket_number, user_id, name, email, type, order_number, subject, message, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
        `TMP-${randomToken(6)}`,
        req.user?.id ?? null,
        data.name,
        data.email.toLowerCase(),
        data.type,
        data.orderNumber || null,
        data.subject,
        data.message,
        now,
        now,
      );
      const ticketNumber = `TKT-${100000 + ins.lastInsertRowid}`;
      run('UPDATE support_tickets SET ticket_number = ? WHERE id = ?', ticketNumber, ins.lastInsertRowid);
      run('INSERT INTO support_messages (ticket_id, sender, user_id, message, created_at) VALUES (?, ?, ?, ?, ?)', ins.lastInsertRowid, 'customer', req.user?.id ?? null, data.message, now);
      return ins.lastInsertRowid;
    });
    const ticket = get<{ ticket_number: string }>('SELECT ticket_number FROM support_tickets WHERE id = ?', ticketId)!;
    const confirm = buildEmail(`We received your request (${ticket.ticket_number})`, [
      `Hello ${data.name},`,
      `Thank you for contacting Paw Haven. Your ticket number is ${ticket.ticket_number}. Our team will reply by email.`,
      `Subject: ${data.subject}`,
    ]);
    void sendEmail({ to: data.email, subject: `Paw Haven support ticket ${ticket.ticket_number}`, body: confirm.body, html: confirm.html, template: 'support_confirmation' });
    const store = getSetting('store');
    if (store.email) {
      void sendEmail({
        to: store.email,
        subject: `New support ticket ${ticket.ticket_number}: ${data.subject}`,
        body: `From: ${data.name} <${data.email}>\nType: ${data.type}\n${data.orderNumber ? `Order: ${data.orderNumber}\n` : ''}\n${data.message}`,
        template: 'support_staff_notification',
      });
    }
    res.status(201).json({ ok: true, ticketNumber: ticket.ticket_number, message: 'Your message was sent. Keep the ticket number for follow-up.' });
  }),
);

function assertTicketAccess(ticket: { user_id: number | null; email: string }, req: Parameters<typeof assertOrderAccess>[1]): void {
  const user = req.user;
  if (user && user.role !== 'customer') return;
  if (user && ticket.user_id === user.id) return;
  const headerEmail = req.headers['x-ticket-email'];
  const queryEmail = typeof req.query.email === 'string' ? req.query.email : '';
  const email = ((Array.isArray(headerEmail) ? headerEmail[0] : headerEmail) || queryEmail || '').trim().toLowerCase();
  if (email && ticket.email.toLowerCase() === email) return;
  if (user && ticket.email.toLowerCase() === user.email.toLowerCase()) return;
  throw new AppError(403, 'You do not have permission to view this ticket.', 'FORBIDDEN');
}

supportRouter.get(
  '/tickets/:ticketNumber',
  optionalAuth,
  route(async (req, res) => {
    const ticket = get<{ id: number; ticket_number: string; user_id: number | null; email: string; name: string; type: string; order_number: string | null; subject: string; status: string; created_at: string; updated_at: string }>(
      'SELECT * FROM support_tickets WHERE ticket_number = ?',
      String(req.params.ticketNumber),
    );
    if (!ticket) throw new AppError(404, 'Ticket not found.', 'NOT_FOUND');
    assertTicketAccess(ticket, req);
    const messages = all<{ sender: string; message: string; created_at: string }>('SELECT sender, message, created_at FROM support_messages WHERE ticket_id = ? ORDER BY id ASC', ticket.id);
    res.json({
      ticket: {
        ticketNumber: ticket.ticket_number,
        name: ticket.name,
        email: ticket.email,
        type: ticket.type,
        orderNumber: ticket.order_number,
        subject: ticket.subject,
        status: ticket.status,
        createdAt: ticket.created_at,
        updatedAt: ticket.updated_at,
      },
      messages: messages.map((m) => ({ sender: m.sender, message: m.message, createdAt: m.created_at })),
    });
  }),
);

supportRouter.post(
  '/tickets/:ticketNumber/messages',
  optionalAuth,
  route(async (req, res) => {
    const data = validate(z.object({ message: z.string().trim().min(1, 'Write a message.').max(4000), email: z.string().trim().email().max(254).optional() }), req.body);
    const ticket = get<{ id: number; user_id: number | null; email: string; status: string; subject: string; ticket_number: string }>('SELECT * FROM support_tickets WHERE ticket_number = ?', String(req.params.ticketNumber));
    if (!ticket) throw new AppError(404, 'Ticket not found.', 'NOT_FOUND');
    if (req.query.email === undefined && data.email) req.query.email = data.email;
    assertTicketAccess(ticket, req);
    const isStaff = !!req.user && req.user.role !== 'customer';
    const now = nowIso();
    run('INSERT INTO support_messages (ticket_id, sender, user_id, message, created_at) VALUES (?, ?, ?, ?, ?)', ticket.id, isStaff ? 'staff' : 'customer', req.user?.id ?? null, data.message, now);
    run('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?', isStaff ? 'pending' : 'open', now, ticket.id);
    if (isStaff) {
      const content = buildEmail(`Reply to your Paw Haven ticket ${ticket.ticket_number}`, [
        'Hello,',
        `The Paw Haven team replied to your request "${ticket.subject}":`,
        data.message,
        `View the conversation: ${req.headers.origin || ''}/support/${ticket.ticket_number}?email=${encodeURIComponent(ticket.email)}`,
      ]);
      void sendEmail({ to: ticket.email, subject: `Paw Haven support reply - ${ticket.ticket_number}`, body: content.body, html: content.html, template: 'support_reply' });
    } else {
      const store = getSetting('store');
      if (store.email) {
        void sendEmail({ to: store.email, subject: `Customer reply on ticket ${ticket.ticket_number}`, body: `${data.message}\n\nReply from the Staff > Support section in the admin dashboard.`, template: 'support_customer_reply' });
      }
    }
    res.status(201).json({ ok: true, messages: all('SELECT sender, message, created_at FROM support_messages WHERE ticket_id = ? ORDER BY id ASC', ticket.id) });
  }),
);

accountRouter.get(
  '/recommendations',
  requireAuth,
  route(async (req, res) => {
    res.json({ items: getRecommendations(req.user!.id, 8) });
  }),
);

accountRouter.get(
  '/tickets',
  requireAuth,
  route(async (req, res) => {
    const rows = all<Record<string, unknown>>(
      'SELECT ticket_number, type, subject, status, order_number, created_at, updated_at FROM support_tickets WHERE user_id = ? OR email = ? COLLATE NOCASE ORDER BY id DESC LIMIT 50',
      req.user!.id,
      req.user!.email,
    );
    res.json({
      tickets: rows.map((t) => ({ ticketNumber: t.ticket_number, type: t.type, subject: t.subject, status: t.status, orderNumber: t.order_number, createdAt: t.created_at, updatedAt: t.updated_at })),
    });
  }),
);

export { resolveCartForRequest, MAIN_BRANCH_ID };

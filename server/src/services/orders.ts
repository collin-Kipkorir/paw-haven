import { all, get, run, tx } from '../db.js';
import { AppError, addMinutes, formatCents, intParam, nowIso, uuid } from '../utils.js';
import { APP_URL } from '../env.js';
import { getSetting } from '../settings.js';
import type { AuthUser, Role, UserRow } from '../auth.js';
import { changeStock, commitReservedStock, getAvailable, releaseStock, reserveStock, MAIN_BRANCH_ID } from './inventory.js';
import { clearCart, findCart, getCartItems, parseImages } from './cart.js';
import { priceCart, type FulfillmentMethod, type ProductRow } from './pricing.js';
import { createStripeRefund, createCheckoutSession, getStripe, isStripeConfigured } from './stripe.js';
import { buildEmail, sendEmail } from './email.js';

export interface OrderRow {
  id: number;
  order_number: string;
  user_id: number | null;
  channel: 'online';
  status: string;
  payment_status: string;
  fulfillment_method: FulfillmentMethod | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  shipping_line1: string | null;
  shipping_line2: string | null;
  shipping_city: string | null;
  shipping_state: string | null;
  shipping_zip: string | null;
  delivery_instructions: string | null;
  subtotal_cents: number;
  discount_cents: number;
  discount_code: string | null;
  loyalty_discount_cents: number;
  subscription_id: number | null;
  tax_cents: number;
  tax_rate_bps: number;
  tax_note: string | null;
  shipping_cents: number;
  total_cents: number;
  currency: string;
  tracking_number: string | null;
  carrier: string | null;
  stripe_session_id: string | null;
  stripe_payment_intent_id: string | null;
  payment_method: string | null;
  refunded_cents: number;
  loyalty_points_earned: number;
  loyalty_points_redeemed: number;
  reservation_expires_at: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: number;
  order_id: number;
  product_id: number;
  name: string;
  sku: string;
  unit_price_cents: number;
  quantity: number;
  line_discount_cents: number;
  line_total_cents: number;
  is_subscription_eligible: number;
}

export interface OrderEventRow {
  id: number;
  order_id: number;
  type: string;
  message: string;
  visible_to_customer: number;
  created_by: number | null;
  created_at: string;
}

export const ORDER_STATUSES = ['pending_payment', 'paid', 'processing', 'packed', 'shipped', 'in_transit', 'delivered', 'cancelled', 'refunded'] as const;

export function getOrderById(id: number): OrderRow | undefined {
  return get<OrderRow>('SELECT * FROM orders WHERE id = ?', id);
}

export function getOrderByNumber(orderNumber: string): OrderRow | undefined {
  return get<OrderRow>('SELECT * FROM orders WHERE order_number = ?', orderNumber);
}

export function getOrderItems(orderId: number): OrderItemRow[] {
  return all<OrderItemRow>('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', orderId);
}

export function addOrderEvent(orderId: number, type: string, message: string, opts?: { visible?: boolean; userId?: number | null }): void {
  run(
    'INSERT INTO order_events (order_id, type, message, visible_to_customer, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    orderId,
    type,
    message,
    opts?.visible === false ? 0 : 1,
    opts?.userId ?? null,
    nowIso(),
  );
}

export function serializeOrder(order: OrderRow) {
  const items = getOrderItems(order.id).map((i) => ({
    id: i.id,
    productId: i.product_id,
    name: i.name,
    sku: i.sku,
    unitPriceCents: i.unit_price_cents,
    quantity: i.quantity,
    lineDiscountCents: i.line_discount_cents,
    lineTotalCents: i.line_total_cents,
    isSubscriptionEligible: !!i.is_subscription_eligible,
  }));
  const events = all<OrderEventRow & { user_name: string | null }>(
    `SELECT e.*, u.name AS user_name FROM order_events e LEFT JOIN users u ON u.id = e.created_by WHERE e.order_id = ? ORDER BY e.id ASC`,
    order.id,
  );
  const refunds = all<{ id: number; amount_cents: number; reason: string | null; restock: number; stripe_refund_id: string | null; created_at: string; created_by_name: string | null }>(
    `SELECT r.id, r.amount_cents, r.reason, r.restock, r.stripe_refund_id, r.created_at, u.name AS created_by_name
     FROM refunds r LEFT JOIN users u ON u.id = r.created_by WHERE r.order_id = ? ORDER BY r.id ASC`,
    order.id,
  );
  return {
    id: order.id,
    orderNumber: order.order_number,
    channel: 'online' as const,
    userId: order.user_id,
    status: order.status,
    paymentStatus: order.payment_status,
    fulfillmentMethod: order.fulfillment_method,
    customer: { name: order.customer_name, email: order.customer_email, phone: order.customer_phone },
    shipping: {
      line1: order.shipping_line1,
      line2: order.shipping_line2,
      city: order.shipping_city,
      state: order.shipping_state,
      zip: order.shipping_zip,
    },
    deliveryInstructions: order.delivery_instructions,
    subtotalCents: order.subtotal_cents,
    discountCents: order.discount_cents,
    discountCode: order.discount_code,
    loyaltyDiscountCents: order.loyalty_discount_cents,
    taxCents: order.tax_cents,
    taxRateBps: order.tax_rate_bps,
    taxNote: order.tax_note,
    shippingCents: order.shipping_cents,
    totalCents: order.total_cents,
    currency: order.currency,
    tracking: { number: order.tracking_number, carrier: order.carrier },
    paymentMethod: order.payment_method,
    refundedCents: order.refunded_cents,
    loyaltyPointsEarned: order.loyalty_points_earned,
    loyaltyPointsRedeemed: order.loyalty_points_redeemed,
    reservationExpiresAt: order.reservation_expires_at,
    paidAt: order.paid_at,
    shippedAt: order.shipped_at,
    deliveredAt: order.delivered_at,
    cancelledAt: order.cancelled_at,
    refundedAt: order.refunded_at,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    items,
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      message: e.message,
      visibleToCustomer: !!e.visible_to_customer,
      createdAt: e.created_at,
      by: e.user_name,
    })),
    refunds: refunds.map((r) => ({
      id: r.id,
      amountCents: r.amount_cents,
      reason: r.reason,
      restock: !!r.restock,
      stripeRefundId: r.stripe_refund_id,
      createdAt: r.created_at,
      createdByName: r.created_by_name,
    })),
  };
}

export type OrderView = ReturnType<typeof serializeOrder>;

function insertOrderNumber(id: number): string {
  return `PH-${100000 + id}`;
}

function awardLoyaltyPoints(order: OrderRow, basisOverride?: number): void {
  if (!order.user_id) return;
  const loyalty = getSetting('loyalty');
  if (!loyalty.enabled || loyalty.earnPointsPerDollar <= 0) return;
  const basis =
    basisOverride !== undefined
      ? basisOverride
      : Math.max(0, order.subtotal_cents - order.discount_cents - order.loyalty_discount_cents);
  const points = Math.floor((basis / 100) * loyalty.earnPointsPerDollar);
  if (points <= 0) return;
  const ins = run(
    `INSERT OR IGNORE INTO loyalty_transactions (user_id, order_id, points, type, note, created_at) VALUES (?, ?, ?, 'earn', ?, ?)`,
    order.user_id,
    order.id,
    points,
    `Points earned on order ${order.order_number}`,
    nowIso(),
  );
  if (ins.changes === 1) {
    run('UPDATE users SET loyalty_points = loyalty_points + ?, updated_at = ? WHERE id = ?', points, nowIso(), order.user_id);
    run('UPDATE orders SET loyalty_points_earned = ? WHERE id = ?', points, order.id);
  }
}

function reverseRedemptionForCancelledOrder(order: OrderRow): void {
  if (!order.user_id || order.loyalty_points_redeemed <= 0) return;
  const alreadyReversed = get<{ id: number }>(
    `SELECT id FROM loyalty_transactions WHERE order_id = ? AND user_id = ? AND type = 'adjust' AND note LIKE 'Points returned%'`,
    order.id,
    order.user_id,
  );
  if (alreadyReversed) return;
  run('UPDATE users SET loyalty_points = loyalty_points + ?, updated_at = ? WHERE id = ?', order.loyalty_points_redeemed, nowIso(), order.user_id);
  run(
    `INSERT INTO loyalty_transactions (user_id, order_id, points, type, note, created_at) VALUES (?, ?, ?, 'adjust', ?, ?)`,
    order.user_id,
    order.id,
    order.loyalty_points_redeemed,
    `Points returned for cancelled order ${order.order_number}`,
    nowIso(),
  );
}

export interface OnlineOrderInput {
  userId?: number | null;
  cartId?: string | null;
  contact: { name: string; email: string; phone: string };
  fulfillmentMethod: FulfillmentMethod;
  address?: { line1?: string | null; line2?: string | null; city?: string | null; state?: string | null; zip?: string | null } | null;
  deliveryInstructions?: string | null;
  redeemPoints?: number;
}

export async function createOnlineOrder(input: OnlineOrderInput): Promise<{ order: OrderView; paymentUrl: string | null; paymentNote: string }> {
  const holdMinutes = getSetting('reservations').holdMinutes || 30;
  const loyalty = getSetting('loyalty');

  const orderId = tx(() => {
    const cart = findCart(input.userId, input.cartId);
    if (!cart) throw new AppError(400, 'Your cart is empty.', 'EMPTY_CART');
    const cartItems = getCartItems(cart.id);
    if (cartItems.length === 0) throw new AppError(400, 'Your cart is empty.', 'EMPTY_CART');

    const items: { product: ProductRow; quantity: number }[] = [];
    for (const ci of cartItems) {
      const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', ci.product_id);
      if (!product || product.status !== 'active') {
        throw new AppError(409, 'A product in your cart is no longer available. Remove it and try again.', 'PRODUCT_UNAVAILABLE');
      }
      const available = getAvailable(product.id, MAIN_BRANCH_ID);
      if (ci.quantity > available) {
        throw new AppError(409, `Only ${available} unit(s) of ${product.name} are available. Update your cart and try again.`, 'INSUFFICIENT_STOCK');
      }
      items.push({ product, quantity: ci.quantity });
    }

    const addr = input.address || null;
    if (!addr || !addr.line1 || !addr.city || !addr.state || !addr.zip) {
      throw new AppError(400, 'A complete shipping address is required for delivery.', 'ADDRESS_REQUIRED');
    }
    const priceInput = {
      items,
      discountCode: cart.discount_code,
      fulfillmentMethod: input.fulfillmentMethod,
      address: addr,
      taxAddressState: addr.state || null,
      taxAddressCity: addr.city || null,
      taxAddressZip: addr.zip || null,
    };

    // Work out loyalty redemption before the final price.
    let redeemPoints = 0;
    let loyaltyCents = 0;
    if (input.redeemPoints && input.redeemPoints > 0) {
      if (!input.userId) throw new AppError(401, 'Sign in to redeem loyalty points.', 'UNAUTHENTICATED');
      if (!loyalty.enabled) throw new AppError(400, 'Loyalty points are not enabled.', 'LOYALTY_DISABLED');
      if (!Number.isInteger(input.redeemPoints)) throw new AppError(400, 'Points must be a whole number.', 'INVALID_POINTS');
      const user = get<UserRow>('SELECT * FROM users WHERE id = ?', input.userId);
      if (!user) throw new AppError(401, 'You must be signed in.', 'UNAUTHENTICATED');
      if (input.redeemPoints < loyalty.minRedeemPoints) throw new AppError(400, `You need at least ${loyalty.minRedeemPoints} points to redeem.`, 'INVALID_POINTS');
      if (input.redeemPoints > user.loyalty_points) throw new AppError(400, 'You do not have enough loyalty points.', 'INVALID_POINTS');
      const base = priceCart({ ...priceInput, redeemPointsCents: 0 });
      const maxUsefulCents = Math.max(0, base.subtotalCents - base.discountCents);
      const pointsPerDollar = loyalty.redeemPointsPerDollar;
      if (pointsPerDollar <= 0) throw new AppError(400, 'Loyalty redemption is not configured.', 'LOYALTY_DISABLED');
      const maxUsefulPoints = Math.floor((maxUsefulCents * pointsPerDollar) / 100);
      redeemPoints = Math.min(input.redeemPoints, maxUsefulPoints);
      if (redeemPoints < loyalty.minRedeemPoints) throw new AppError(400, `You need at least ${loyalty.minRedeemPoints} usable points for this order.`, 'INVALID_POINTS');
      loyaltyCents = Math.floor((redeemPoints * 100) / pointsPerDollar);
    }

    const pricing = priceCart({ ...priceInput, redeemPointsCents: loyaltyCents });
    // priceCart may cap the loyalty discount; align deducted points with the capped value.
    if (redeemPoints > 0 && pricing.loyaltyDiscountCents < loyaltyCents) {
      loyaltyCents = pricing.loyaltyDiscountCents;
      redeemPoints = Math.floor((loyaltyCents * loyalty.redeemPointsPerDollar) / 100);
      if (redeemPoints < loyalty.minRedeemPoints) throw new AppError(400, 'Not enough points can be applied to this order.', 'INVALID_POINTS');
    }

    const now = nowIso();
    const expiresAt = addMinutes(new Date(), holdMinutes).toISOString();
    const tmpNumber = `TMP-${uuid()}`;
    const ins = run(
      `INSERT INTO orders (order_number, user_id, channel, status, payment_status, fulfillment_method, customer_name, customer_email, customer_phone,
        shipping_line1, shipping_line2, shipping_city, shipping_state, shipping_zip, delivery_instructions,
        subtotal_cents, discount_cents, discount_code, loyalty_discount_cents, tax_cents, tax_rate_bps, tax_note, shipping_cents, total_cents, currency,
        loyalty_points_redeemed, reservation_expires_at, created_at, updated_at)
       VALUES (?, ?, 'online', 'pending_payment', 'unpaid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?)`,
      tmpNumber,
      input.userId ?? null,
      input.fulfillmentMethod,
      input.contact.name,
      input.contact.email,
      input.contact.phone,
      addr?.line1 ?? null,
      addr?.line2 ?? null,
      addr?.city ?? null,
      addr?.state?.toUpperCase() ?? null,
      addr?.zip ?? null,
      input.deliveryInstructions ?? null,
      pricing.subtotalCents,
      pricing.discountCents,
      pricing.discountCode,
      pricing.loyaltyDiscountCents,
      pricing.taxCents,
      pricing.taxRateBps,
      pricing.taxNote,
      pricing.shippingCents,
      pricing.totalCents,
      redeemPoints,
      expiresAt,
      now,
      now,
    );
    const id = ins.lastInsertRowid;
    const orderNumber = insertOrderNumber(id);
    run('UPDATE orders SET order_number = ? WHERE id = ?', orderNumber, id);

    for (const line of pricing.items) {
      reserveStock(line.product.id, line.quantity, { orderNumber, userId: input.userId ?? null, branchId: MAIN_BRANCH_ID, reason: `Reserved for online order ${orderNumber}` });
      run(
        `INSERT INTO order_items (order_id, product_id, name, sku, unit_price_cents, quantity, line_discount_cents, line_total_cents, is_subscription_eligible)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        line.product.id,
        line.product.name,
        line.product.sku,
        line.unitPriceCents,
        line.quantity,
        line.lineDiscountCents,
        line.lineTotalCents,
        line.product.is_subscription_eligible,
      );
      run('UPDATE products SET updated_at = ? WHERE id = ?', now, line.product.id);
    }

    if (pricing.discountId) {
      const upd = run(
        'UPDATE discounts SET used_count = used_count + 1 WHERE id = ? AND (usage_limit IS NULL OR used_count < usage_limit)',
        pricing.discountId,
      );
      if (upd.changes !== 1) throw new AppError(400, 'This discount code has reached its usage limit.', 'INVALID_DISCOUNT_CODE');
    }

    if (redeemPoints > 0 && input.userId) {
      const upd = run(
        'UPDATE users SET loyalty_points = loyalty_points - ?, updated_at = ? WHERE id = ? AND loyalty_points >= ?',
        redeemPoints,
        now,
        input.userId,
        redeemPoints,
      );
      if (upd.changes !== 1) throw new AppError(400, 'You do not have enough loyalty points.', 'INVALID_POINTS');
      run(
        `INSERT INTO loyalty_transactions (user_id, order_id, points, type, note, created_at) VALUES (?, ?, ?, 'redeem', ?, ?)`,
        input.userId,
        id,
        -redeemPoints,
        `Redeemed on order ${orderNumber}`,
        now,
      );
    }

    addOrderEvent(id, 'order_created', `Order ${orderNumber} was placed and is waiting for payment confirmation.`, { userId: input.userId ?? null });
    clearCart(cart.id);
    return id;
  });

  let order = getOrderById(orderId)!;
  let paymentUrl: string | null = null;
  let paymentNote = '';

  if (isStripeConfigured()) {
    try {
      const session = await createCheckoutSession({
        orderId: order.id,
        orderNumber: order.order_number,
        customerEmail: order.customer_email,
        amountCents: order.total_cents,
        description: `Paw Haven order ${order.order_number}`,
        successUrl: `${APP_URL}/order/${order.order_number}?payment=success`,
        cancelUrl: `${APP_URL}/order/${order.order_number}?payment=cancelled`,
        expiresAt: new Date(order.reservation_expires_at || addMinutes(new Date(), holdMinutes).toISOString()),
      });
      if (session && session.url) {
        run('UPDATE orders SET stripe_session_id = ?, updated_at = ? WHERE id = ?', session.id, nowIso(), order.id);
        paymentUrl = session.url;
        paymentNote = 'Complete payment on Stripe Checkout to confirm your order.';
      }
      order = getOrderById(orderId)!;
    } catch (err) {
      paymentNote = 'The card payment provider could not be reached. Your order is saved as Pending Payment. Try the payment again from the order page.';
      addOrderEvent(order.id, 'payment_error', 'Could not start the payment session. Customer can retry payment.', { visible: false });
      console.error('[stripe] failed to create checkout session', err instanceof Error ? err.message : err);
    }
  } else {
    paymentNote = 'Online card payment is not configured on this server yet, so the order stays in Pending Payment. Stock is held for a short time.';
  }

  const emailContent = buildEmail(
    `Order ${order.order_number} received`,
    [
      `Hello ${order.customer_name},`,
      `We received your order ${order.order_number} for ${formatCents(order.total_cents)}. It is waiting for payment confirmation.`,
      paymentUrl ? 'Complete your payment using the secure Stripe checkout link below.' : paymentNote,
      `Stock for this order is held until ${new Date(order.reservation_expires_at || nowIso()).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })} (Pacific Time).`,
    ],
    paymentUrl ? { label: 'Pay for your order', url: paymentUrl } : undefined,
  );
  void sendEmail({ to: order.customer_email, subject: `Paw Haven order ${order.order_number} received`, body: emailContent.body, html: emailContent.html, template: 'order_received' });

  return { order: serializeOrder(order), paymentUrl, paymentNote };
}

export type PaymentOutcome = 'paid' | 'already_paid' | 'amount_mismatch' | 'requires_refund';

export interface PaymentInfo {
  provider: string;
  providerRef?: string | null;
  amountCents: number;
  paymentIntentId?: string | null;
  paymentMethod?: string | null;
}

/** Applies a verified payment to an order. Idempotent: an order is only marked paid once. */
export function markOrderPaid(orderId: number, payment: PaymentInfo): { outcome: PaymentOutcome; order: OrderRow } {
  return tx(() => {
    const order = getOrderById(orderId);
    if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
    if (order.payment_status === 'paid' || order.payment_status === 'partially_refunded' || order.payment_status === 'refunded') {
      return { outcome: 'already_paid' as PaymentOutcome, order };
    }
    const now = nowIso();
    if (payment.amountCents < order.total_cents) {
      run(
        `INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status, created_at) VALUES (?, ?, ?, ?, 'amount_mismatch', ?)`,
        order.id,
        payment.provider,
        payment.providerRef ?? null,
        payment.amountCents,
        now,
      );
      addOrderEvent(order.id, 'payment_mismatch', `A payment of ${formatCents(payment.amountCents)} did not match the order total of ${formatCents(order.total_cents)}. The order was not marked as paid.`, { visible: true });
      return { outcome: 'amount_mismatch' as PaymentOutcome, order };
    }
    if (order.status === 'cancelled' || order.status === 'refunded') {
      run(
        `INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status, created_at) VALUES (?, ?, ?, ?, 'requires_refund', ?)`,
        order.id,
        payment.provider,
        payment.providerRef ?? null,
        payment.amountCents,
        now,
      );
      run('UPDATE orders SET payment_status = ?, stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id), paid_at = COALESCE(paid_at, ?), updated_at = ? WHERE id = ?', 'paid', payment.paymentIntentId ?? null, now, now, order.id);
      addOrderEvent(order.id, 'late_payment', `Payment of ${formatCents(payment.amountCents)} arrived after the order was cancelled. A refund is required.`, { visible: false });
      return { outcome: 'requires_refund' as PaymentOutcome, order: getOrderById(orderId)! };
    }

    const items = getOrderItems(order.id);
    let stockError: string | null = null;
    try {
      tx(() => {
        for (const item of items) {
          commitReservedStock(item.product_id, item.quantity, {
            orderNumber: order.order_number,
            userId: order.user_id,
            branchId: MAIN_BRANCH_ID,
            type: 'sale_online',
          });
        }
      });
    } catch (err) {
      stockError = err instanceof AppError ? err.message : 'Stock could not be reserved.';
      if (!(err instanceof AppError)) throw err;
    }

    if (stockError) {
      run(
        `INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status, created_at) VALUES (?, ?, ?, ?, 'requires_refund', ?)`,
        order.id,
        payment.provider,
        payment.providerRef ?? null,
        payment.amountCents,
        now,
      );
      run('UPDATE orders SET payment_status = ?, stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id), paid_at = COALESCE(paid_at, ?), updated_at = ? WHERE id = ?', 'paid', payment.paymentIntentId ?? null, now, now, order.id);
      addOrderEvent(order.id, 'stock_unavailable', `Payment received, but stock is no longer available (${stockError}). A refund is required.`, { visible: false });
      return { outcome: 'requires_refund' as PaymentOutcome, order: getOrderById(orderId)! };
    }

    run(
      `UPDATE orders SET status = 'paid', payment_status = 'paid', paid_at = ?, updated_at = ?, stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id), payment_method = COALESCE(?, payment_method),
       reservation_expires_at = NULL WHERE id = ?`,
      now,
      now,
      payment.paymentIntentId ?? null,
      payment.paymentMethod ?? null,
      order.id,
    );
    run(
      `INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status, created_at) VALUES (?, ?, ?, ?, 'succeeded', ?)`,
      order.id,
      payment.provider,
      payment.providerRef ?? null,
      payment.amountCents,
      now,
    );
    addOrderEvent(order.id, 'payment_confirmed', 'Payment confirmed. Your order is now being prepared.', { userId: null });
    const fresh = getOrderById(order.id)!;
    awardLoyaltyPoints(fresh);
    return { outcome: 'paid' as PaymentOutcome, order: getOrderById(order.id)! };
  });
}

/** Handles a verified Stripe payment: marks paid or records that a refund is needed. */
export async function applyStripePayment(orderId: number, payment: PaymentInfo): Promise<PaymentOutcome> {
  const result = markOrderPaid(orderId, payment);
  if (result.outcome === 'paid') {
    const order = getOrderById(orderId)!;
    const content = buildEmail(
      `Payment confirmed for order ${order.order_number}`,
      [
        `Hello ${order.customer_name},`,
        `We received your payment of ${formatCents(order.total_cents)}. Your order is confirmed.`,
        `Order total: ${formatCents(order.total_cents)}`,
        `Points earned: ${order.loyalty_points_earned}`,
      ],
      { label: 'View your order', url: `${APP_URL}/order/${order.order_number}` },
    );
    void sendEmail({ to: order.customer_email, subject: `Payment confirmed - order ${order.order_number}`, body: content.body, html: content.html, template: 'payment_confirmed' });
  } else if (result.outcome === 'requires_refund') {
    await handlePaymentNeedingRefund(result.order, payment);
  }
  return result.outcome;
}

async function handlePaymentNeedingRefund(order: OrderRow, payment: PaymentInfo): Promise<void> {
  const now = nowIso();
  let autoRefunded = false;
  if (payment.paymentIntentId && isStripeConfigured()) {
    try {
      const refund = await createStripeRefund(payment.paymentIntentId, payment.amountCents, 'Payment received after order could not be fulfilled');
      tx(() => {
        run(
          'INSERT INTO refunds (order_id, amount_cents, reason, restock, stripe_refund_id, created_by, created_at) VALUES (?, ?, ?, 0, ?, NULL, ?)',
          order.id,
          payment.amountCents,
          'Automatic refund: payment received after the order was cancelled or stock was unavailable.',
          refund.id,
          now,
        );
        run(
          `UPDATE orders SET payment_status = 'refunded', status = 'refunded', refunded_cents = ?, refunded_at = ?, refunded_cents = ?, updated_at = ? WHERE id = ?`,
          payment.amountCents,
          now,
          payment.amountCents,
          now,
          order.id,
        );
        addOrderEvent(order.id, 'refunded', `Payment of ${formatCents(payment.amountCents)} was automatically refunded through Stripe.`, { visible: true });
      });
      autoRefunded = true;
    } catch (err) {
      console.error('[stripe] automatic refund failed', err instanceof Error ? err.message : err);
      addOrderEvent(order.id, 'refund_required', 'Automatic refund failed. An administrator must refund this payment from the admin dashboard.', { visible: false });
    }
  }
  if (!autoRefunded) {
    addOrderEvent(order.id, 'refund_required', 'This payment needs a manual refund by an administrator.', { visible: false });
  }
}

/** Verifies payment status directly with Stripe (server-side) for the order return page. */
export async function verifyPaymentWithStripe(orderNumber: string): Promise<{ paid: boolean; message: string; order: OrderView }> {
  const order = getOrderByNumber(orderNumber);
  if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
  if (order.payment_status === 'paid' || order.payment_status === 'partially_refunded') {
    return { paid: true, message: 'Payment is confirmed.', order: serializeOrder(order) };
  }
  if (!order.stripe_session_id) {
    return { paid: false, message: 'No card payment is pending for this order.', order: serializeOrder(order) };
  }
  if (!isStripeConfigured()) {
    return { paid: false, message: 'Stripe is not configured on this server.', order: serializeOrder(order) };
  }
  const { retrieveCheckoutSession } = await import('./stripe.js');
  const session = await retrieveCheckoutSession(order.stripe_session_id);
  if (!session) {
    return { paid: false, message: 'Payment session was not found.', order: serializeOrder(order) };
  }
  if (session.payment_status === 'paid') {
    const pi = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;
    await applyStripePayment(order.id, {
      provider: 'stripe',
      providerRef: typeof session.payment_intent === 'string' ? session.payment_intent : session.id,
      amountCents: session.amount_total ?? order.total_cents,
      paymentIntentId: pi,
      paymentMethod: 'card',
    });
    return { paid: true, message: 'Payment is confirmed.', order: serializeOrder(getOrderById(order.id)!) };
  }
  return { paid: false, message: `Payment is not confirmed yet (Stripe status: ${session.payment_status}).`, order: serializeOrder(order) };
}

/** Retries creating a Stripe Checkout Session for a pending order. */
export async function retryStripeCheckout(orderNumber: string, userId: number | null): Promise<{ paymentUrl: string | null; message: string }> {
  const order = getOrderByNumber(orderNumber);
  if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
  if (userId !== order.user_id) throw new AppError(403, 'You do not have permission to access this order.', 'FORBIDDEN');
  if (order.status !== 'pending_payment' || order.payment_status !== 'unpaid') {
    throw new AppError(400, 'This order is not waiting for payment.', 'INVALID_STATE');
  }
  if (!isStripeConfigured()) {
    throw new AppError(503, 'Online card payment is not configured on this server. Contact the store for help with this order.', 'INTEGRATION_NOT_CONFIGURED');
  }
  const holdMinutes = getSetting('reservations').holdMinutes || 30;
  const session = await createCheckoutSession({
    orderId: order.id,
    orderNumber: order.order_number,
    customerEmail: order.customer_email,
    amountCents: order.total_cents,
    description: `Paw Haven order ${order.order_number}`,
    successUrl: `${APP_URL}/order/${order.order_number}?payment=success`,
    cancelUrl: `${APP_URL}/order/${order.order_number}?payment=cancelled`,
    expiresAt: addMinutes(new Date(), holdMinutes),
  });
  if (!session || !session.url) throw new AppError(502, 'The payment provider did not return a checkout link.', 'PAYMENT_PROVIDER_ERROR');
  run('UPDATE orders SET stripe_session_id = ?, reservation_expires_at = ?, updated_at = ? WHERE id = ?', session.id, addMinutes(new Date(), holdMinutes).toISOString(), nowIso(), order.id);
  return { paymentUrl: session.url, message: 'Checkout session created.' };
}

export async function cancelOrder(orderNumber: string, actor: { id: number; role: Role } | null): Promise<OrderView> {
  const order = getOrderByNumber(orderNumber);
  if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
  if (!actor) throw new AppError(401, 'You must be signed in.', 'UNAUTHENTICATED');
  if (actor.role === 'customer' && order.user_id !== actor.id) throw new AppError(403, 'You do not have permission to cancel this order.', 'FORBIDDEN');
  if (order.status !== 'pending_payment') throw new AppError(400, 'Only orders waiting for payment can be cancelled. Paid orders can be refunded by the store.', 'INVALID_STATE');
  tx(() => {
    const items = getOrderItems(order.id);
    for (const item of items) {
      releaseStock(item.product_id, item.quantity, { orderNumber: order.order_number, userId: actor.id, branchId: MAIN_BRANCH_ID });
    }
    const now = nowIso();
    run(`UPDATE orders SET status = 'cancelled', cancelled_at = ?, reservation_expires_at = NULL, updated_at = ? WHERE id = ?`, now, now, order.id);
    reverseRedemptionForCancelledOrder(order);
    addOrderEvent(order.id, 'cancelled', 'The order was cancelled and the held stock was released.', { userId: actor.id });
  });
  const updated = getOrderById(order.id)!;
  const content = buildEmail(`Order ${updated.order_number} cancelled`, [
    `Hello ${updated.customer_name},`,
    `Your order ${updated.order_number} was cancelled. No payment was taken for this order.`,
  ]);
  void sendEmail({ to: updated.customer_email, subject: `Paw Haven order ${updated.order_number} cancelled`, body: content.body, html: content.html, template: 'order_cancelled' });
  return serializeOrder(updated);
}

/** Releases stock holds for pending-payment orders whose hold time has passed. Returns the number of cancelled orders. */
export function releaseExpiredReservations(): number {
  return tx(() => {
    const now = nowIso();
    const expired = all<OrderRow>(
      `SELECT * FROM orders WHERE status = 'pending_payment' AND payment_status = 'unpaid' AND reservation_expires_at IS NOT NULL AND reservation_expires_at < ?`,
      now,
    );
    for (const order of expired) {
      const items = getOrderItems(order.id);
      for (const item of items) {
        releaseStock(item.product_id, item.quantity, { orderNumber: order.order_number, userId: null, branchId: MAIN_BRANCH_ID });
      }
      run(`UPDATE orders SET status = 'cancelled', payment_status = 'failed', cancelled_at = ?, reservation_expires_at = NULL, updated_at = ? WHERE id = ?`, now, now, order.id);
      reverseRedemptionForCancelledOrder(order);
      addOrderEvent(order.id, 'expired', 'The payment window expired before payment was confirmed. The order was cancelled and the held stock was released.', { userId: null });
    }
    return expired.length;
  });
}

const FULFILLMENT_TRANSITIONS: Record<string, string[]> = {
  paid: ['processing', 'shipped'],
  processing: ['packed', 'shipped'],
  packed: ['shipped'],
  shipped: ['in_transit', 'delivered'],
  in_transit: ['delivered'],
};

const FULFILLMENT_MESSAGES: Record<string, string> = {
  processing: 'Your order is being prepared.',
  packed: 'Your order was packed and is ready for dispatch.',
  shipped: 'Your order has shipped.',
  in_transit: 'Your order is in transit.',
  delivered: 'Your order was delivered.',
};

export async function updateFulfillment(
  orderNumber: string,
  input: { status: string; trackingNumber?: string | null; carrier?: string | null; message?: string | null },
  actor: AuthUser,
): Promise<OrderView> {
  const order = getOrderByNumber(orderNumber);
  if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
  if (order.channel !== 'online') throw new AppError(400, 'Fulfillment updates apply to online orders only.', 'INVALID_STATE');
  if (!['paid', 'partially_refunded'].includes(order.payment_status)) {
    throw new AppError(400, 'Only paid orders can move to fulfillment statuses.', 'INVALID_STATE');
  }
  const allowed = FULFILLMENT_TRANSITIONS[order.status] || [];
  if (!allowed.includes(input.status)) {
    throw new AppError(400, `Cannot change status from "${order.status}" to "${input.status}".`, 'INVALID_TRANSITION');
  }
  const now = nowIso();
  tx(() => {
    run(
      `UPDATE orders SET status = ?, tracking_number = COALESCE(?, tracking_number), carrier = COALESCE(?, carrier),
        shipped_at = CASE WHEN ? = 'shipped' THEN ? ELSE shipped_at END,
        delivered_at = CASE WHEN ? = 'delivered' THEN ? ELSE delivered_at END,
        updated_at = ? WHERE id = ?`,
      input.status,
      input.trackingNumber ?? null,
      input.carrier ?? null,
      input.status,
      now,
      input.status,
      now,
      now,
      order.id,
    );
    const base = FULFILLMENT_MESSAGES[input.status];
    const msg = input.message?.trim() ? `${base} ${input.message.trim()}` : base;
    addOrderEvent(order.id, input.status, msg, { userId: actor.id });
  });
  const updated = getOrderById(order.id)!;
  if (['shipped', 'in_transit', 'delivered'].includes(input.status)) {
    const lines = [FULFILLMENT_MESSAGES[input.status], `Order: ${updated.order_number}`];
    if (updated.tracking_number) lines.push(`Tracking number: ${updated.tracking_number}${updated.carrier ? ` (${updated.carrier})` : ''}`);
    if (input.message?.trim()) lines.push(input.message.trim());
    const content = buildEmail(`Update for order ${updated.order_number}`, lines, { label: 'Track your order', url: `${APP_URL}/order/${updated.order_number}` });
    void sendEmail({ to: updated.customer_email, subject: `Paw Haven order ${updated.order_number}: ${FULFILLMENT_MESSAGES[input.status]}`, body: content.body, html: content.html, template: `order_${input.status}` });
  }
  return serializeOrder(updated);
}

export interface RefundInput {
  orderId: number;
  amountCents: number;
  reason: string;
  restock: boolean;
  actor: AuthUser;
}

export async function refundOrder(input: RefundInput): Promise<OrderView> {
  if (input.actor.role !== 'admin' && input.actor.role !== 'manager') {
    throw new AppError(403, 'Only managers and administrators can issue refunds.', 'FORBIDDEN');
  }
  const order = getOrderById(input.orderId);
  if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
  if (!['paid', 'partially_refunded'].includes(order.payment_status)) {
    throw new AppError(400, 'This order has no captured payment to refund.', 'INVALID_STATE');
  }
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new AppError(400, 'Refund amount must be greater than zero.', 'INVALID_REFUND');
  const remaining = order.total_cents - order.refunded_cents;
  if (input.amountCents > remaining) throw new AppError(400, `The refund amount is more than the remaining refundable balance of ${formatCents(remaining)}.`, 'INVALID_REFUND');
  const isFullRefund = input.amountCents === remaining;
  if (input.restock && !isFullRefund) throw new AppError(400, 'Stock can only be restocked for a full refund.', 'INVALID_REFUND');

  let stripeRefundId: string | null = null;
  const paidByStripe = !!order.stripe_payment_intent_id;
  if (paidByStripe) {
    if (!isStripeConfigured()) {
      throw new AppError(501, 'Stripe is not configured on this server. The card refund cannot be processed.', 'INTEGRATION_NOT_CONFIGURED');
    }
    const refund = await createStripeRefund(order.stripe_payment_intent_id!, input.amountCents, input.reason || `Refund for order ${order.order_number}`);
    stripeRefundId = refund.id;
  }

  tx(() => {
    const fresh = getOrderById(order.id)!;
    if (!['paid', 'partially_refunded'].includes(fresh.payment_status)) throw new AppError(400, 'This order has no captured payment to refund.', 'INVALID_STATE');
    const now = nowIso();
    const newRefunded = fresh.refunded_cents + input.amountCents;
    const full = newRefunded >= fresh.total_cents;
    run(
      'INSERT INTO refunds (order_id, amount_cents, reason, restock, stripe_refund_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      order.id,
      input.amountCents,
      input.reason || null,
      input.restock ? 1 : 0,
      stripeRefundId,
      input.actor.id,
      now,
    );
    run(
      `UPDATE orders SET refunded_cents = ?, payment_status = ?, status = ?, refunded_at = ?, updated_at = ? WHERE id = ?`,
      newRefunded,
      full ? 'refunded' : 'partially_refunded',
      full ? 'refunded' : fresh.status,
      now,
      now,
      order.id,
    );
    if (input.restock) {
      for (const item of getOrderItems(order.id)) {
        changeStock({
          productId: item.product_id,
          branchId: MAIN_BRANCH_ID,
          type: 'refund_restock',
          delta: item.quantity,
          reason: `Restocked from refunded order ${fresh.order_number}`,
          userId: input.actor.id,
          referenceType: 'order',
          referenceId: fresh.order_number,
        });
      }
    }
    if (full && fresh.user_id) {
      // Reverse earned points and return redeemed points for a fully refunded order.
      const earned = fresh.loyalty_points_earned;
      if (earned > 0) {
        const user = get<UserRow>('SELECT * FROM users WHERE id = ?', fresh.user_id);
        if (user) {
          const deduct = Math.min(user.loyalty_points, earned);
          if (deduct > 0) {
            run('UPDATE users SET loyalty_points = loyalty_points - ?, updated_at = ? WHERE id = ?', deduct, now, user.id);
            run(
              `INSERT INTO loyalty_transactions (user_id, order_id, points, type, note, created_at) VALUES (?, ?, ?, 'expire', ?, ?)`,
              user.id,
              order.id,
              -deduct,
              `Points reversed for refunded order ${fresh.order_number}`,
              now,
            );
          }
        }
      }
      reverseRedemptionForCancelledOrder(fresh);
      run('UPDATE orders SET loyalty_points_earned = 0 WHERE id = ?', order.id);
    }
    addOrderEvent(order.id, full ? 'refunded' : 'partially_refunded', `Refund of ${formatCents(input.amountCents)} issued by ${input.actor.name}.${input.reason ? ` Reason: ${input.reason}` : ''}`, { userId: input.actor.id });
  });

  const updated = getOrderById(order.id)!;
  const content = buildEmail(`Refund issued for order ${updated.order_number}`, [
    `Hello ${updated.customer_name},`,
    `A refund of ${formatCents(input.amountCents)} was issued for order ${updated.order_number}.`,
    `Total refunded so far: ${formatCents(updated.refunded_cents)}.`,
    'Card refunds can take 5-10 business days to appear on your statement.',
  ]);
  void sendEmail({ to: updated.customer_email, subject: `Refund issued - order ${updated.order_number}`, body: content.body, html: content.html, template: 'refund_issued' });
  return serializeOrder(updated);
}

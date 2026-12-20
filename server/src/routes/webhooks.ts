import type { Request, Response } from 'express';
import type Stripe from 'stripe';
import { get, run } from '../db.js';
import { nowIso } from '../utils.js';
import { constructWebhookEvent, isStripeWebhookConfigured } from '../services/stripe.js';
import { addOrderEvent, applyStripePayment, getOrderById, getOrderItems, getOrderByNumber } from '../services/orders.js';
import { releaseStock } from '../services/inventory.js';
import { reverseRedemptionOnExpiry } from '../services/expiry.js';
import { AppError } from '../utils.js';

/**
 * Stripe webhook handler. The route must be mounted with express.raw({ type: 'application/json' }).
 * - Verifies the Stripe signature.
 * - Uses the Stripe event id to ignore duplicate deliveries (replay protection).
 * - Marks an order paid only from a verified, paid Checkout Session.
 */
export async function stripeWebhookHandler(req: Request, res: Response): Promise<void> {
  try {
    if (!isStripeWebhookConfigured()) {
      res.status(503).json({ error: { message: 'Stripe webhooks are not configured on this server.', code: 'INTEGRATION_NOT_CONFIGURED' } });
      return;
    }
    const rawBody = req.body as Buffer;
    if (!Buffer.isBuffer(rawBody)) {
      res.status(400).json({ error: { message: 'Invalid webhook body.', code: 'INVALID_BODY' } });
      return;
    }
    const event = constructWebhookEvent(rawBody, req.headers['stripe-signature'] as string | undefined);
    const seen = get<{ id: string }>('SELECT id FROM webhook_events WHERE id = ?', event.id);
    if (seen) {
      res.json({ received: true, duplicate: true });
      return;
    }

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderId = Number(session.metadata?.order_id);
        const order = Number.isInteger(orderId) ? getOrderById(orderId) : undefined;
        if (order) {
          if (session.payment_status === 'paid') {
            const pi = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;
            await applyStripePayment(order.id, {
              provider: 'stripe',
              providerRef: pi || session.id,
              amountCents: session.amount_total ?? order.total_cents,
              paymentIntentId: pi,
              paymentMethod: 'card',
            });
          } else {
            addOrderEvent(order.id, 'payment_pending', 'Payment is processing with the payment provider. The order will be confirmed when the provider reports completion.', { visible: true });
          }
        }
        break;
      }
      case 'checkout.session.async_payment_failed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderId = Number(session.metadata?.order_id);
        const order = Number.isInteger(orderId) ? getOrderById(orderId) : undefined;
        if (order && order.status === 'pending_payment') {
          run(`UPDATE orders SET status = 'cancelled', payment_status = 'failed', cancelled_at = ?, reservation_expires_at = NULL, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), order.id);
          for (const item of getOrderItems(order.id)) releaseStock(item.product_id, item.quantity, { orderNumber: order.order_number, userId: null });
          reverseRedemptionOnExpiry(order.id);
          addOrderEvent(order.id, 'payment_failed', 'The payment failed. The order was cancelled and the held stock was released.', { visible: true });
        }
        break;
      }
      case 'checkout.session.expired': {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderId = Number(session.metadata?.order_id);
        const order = Number.isInteger(orderId) ? getOrderById(orderId) : undefined;
        if (order && order.status === 'pending_payment' && order.payment_status === 'unpaid') {
          run(`UPDATE orders SET status = 'cancelled', payment_status = 'failed', cancelled_at = ?, reservation_expires_at = NULL, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), order.id);
          for (const item of getOrderItems(order.id)) releaseStock(item.product_id, item.quantity, { orderNumber: order.order_number, userId: null });
          reverseRedemptionOnExpiry(order.id);
          addOrderEvent(order.id, 'expired', 'The payment window expired before payment was confirmed. The order was cancelled and the held stock was released.', { visible: true });
        }
        break;
      }
      case 'charge.refunded':
      case 'refund.updated':
        // Refunds are started from the admin dashboard, which records them itself. Record the event for traceability only.
        break;
      default:
        break;
    }

    run('INSERT OR IGNORE INTO webhook_events (id, type, processed_at) VALUES (?, ?, ?)', event.id, event.type, nowIso());
    res.json({ received: true });
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: { message: err.message, code: err.code } });
      return;
    }
    console.error('[stripe-webhook] error', err);
    res.status(500).json({ error: { message: 'Webhook processing failed.', code: 'WEBHOOK_ERROR' } });
  }
}

export { getOrderByNumber };

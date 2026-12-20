import Stripe from 'stripe';
import { STRIPE_CONFIGURED, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } from '../env.js';
import { AppError } from '../utils.js';

let client: Stripe | null = null;

export function getStripe(): Stripe | null {
  if (!STRIPE_CONFIGURED) return null;
  if (!client) client = new Stripe(STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 20000 });
  return client;
}

export function isStripeConfigured(): boolean {
  return STRIPE_CONFIGURED;
}

export function isStripeWebhookConfigured(): boolean {
  return STRIPE_CONFIGURED && STRIPE_WEBHOOK_SECRET.length > 0;
}

export interface CheckoutSessionInput {
  orderId: number;
  orderNumber: string;
  customerEmail: string;
  amountCents: number;
  description: string;
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
  customerId?: number | null;
}

/** Creates a Stripe Checkout Session. Returns null when Stripe is not configured. */
export async function createCheckoutSession(input: CheckoutSessionInput): Promise<Stripe.Checkout.Session | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: input.customerEmail,
    client_reference_id: input.orderNumber,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: input.amountCents,
          product_data: { name: input.description },
        },
      },
    ],
    metadata: { order_id: String(input.orderId), order_number: input.orderNumber },
    payment_intent_data: { metadata: { order_id: String(input.orderId), order_number: input.orderNumber } },
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    expires_at: Math.floor(input.expiresAt.getTime() / 1000),
  });
  return session;
}

export async function retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  return stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] });
}

export async function createStripeRefund(paymentIntentId: string, amountCents: number, reason?: string): Promise<Stripe.Refund> {
  const stripe = getStripe();
  if (!stripe) throw new AppError(501, 'Stripe is not configured. Card refunds are unavailable.', 'INTEGRATION_NOT_CONFIGURED');
  return stripe.refunds.create({
    payment_intent: paymentIntentId,
    amount: amountCents,
    metadata: { reason: reason ? reason.slice(0, 200) : 'refund' },
  });
}

export function constructWebhookEvent(rawBody: Buffer, signature: string | undefined): Stripe.Event {
  const stripe = getStripe();
  if (!stripe || !STRIPE_WEBHOOK_SECRET) {
    throw new AppError(503, 'Stripe webhooks are not configured on this server.', 'INTEGRATION_NOT_CONFIGURED');
  }
  if (!signature) throw new AppError(400, 'Missing Stripe signature header.', 'INVALID_SIGNATURE');
  try {
    return stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    throw new AppError(400, `Webhook signature verification failed: ${err instanceof Error ? err.message : 'unknown error'}`, 'INVALID_SIGNATURE');
  }
}

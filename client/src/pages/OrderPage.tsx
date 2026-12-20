import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Clock, PackageSearch, RotateCcw, Search, Truck, XCircle } from 'lucide-react';
import { Seo } from '../components/Seo';
import { Alert, Badge, Button, EmptyState, Field, Input, LoadingBlock, buttonClass } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, errorMessage } from '../lib/api';
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, STATUS_TONES, formatDate, formatMoney } from '../lib/format';
import type { OrderView } from '../lib/types';

const FLOW_ONLINE = [
  { key: 'pending_payment', label: 'Order placed' },
  { key: 'paid', label: 'Payment confirmed' },
  { key: 'processing', label: 'Processing' },
  { key: 'fulfilled', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];

function progressIndex(order: OrderView): number {
  if (order.status === 'pending_payment') return 0;
  if (order.status === 'paid') return 1;
  if (order.status === 'processing') return 2;
  if (['packed', 'shipped', 'in_transit'].includes(order.status)) return 3;
  if (order.status === 'delivered') return 4;
  return -1;
}

export default function OrderPage() {
  const { orderNumber } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const emailParam = (searchParams.get('email') || '').trim();
  const [lookup, setLookup] = useState({ number: orderNumber || '', email: emailParam });
  const [actionMessage, setActionMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [showReturn, setShowReturn] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['order', orderNumber, emailParam, user?.id],
    queryFn: () => api<{ order: OrderView; paymentNote: string | null }>(`/api/orders/${orderNumber}`, { headers: emailParam ? { 'x-order-email': emailParam } : {} }),
    enabled: !!orderNumber,
    retry: false,
  });

  const order = data?.order;

  // When returning from Stripe Checkout, verify the payment with the server (never trust the URL alone).
  useEffect(() => {
    if (!orderNumber || searchParams.get('payment') !== 'success') return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api<{ paid: boolean; message: string }>(`/api/orders/${orderNumber}/verify-payment`, {
          method: 'POST',
          headers: emailParam ? { 'x-order-email': emailParam } : {},
        });
        if (!cancelled) {
          setActionMessage({ tone: res.paid ? 'success' : 'info', text: res.message });
          await queryClient.invalidateQueries({ queryKey: ['order', orderNumber] });
        }
      } catch (err) {
        if (!cancelled) setActionMessage({ tone: 'error', text: errorMessage(err) });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNumber, searchParams.get('payment')]);

  useEffect(() => {
    if (searchParams.get('payment') === 'cancelled') {
      setActionMessage({ tone: 'info', text: 'Payment was not completed. Your order is still waiting for payment while stock is held.' });
    }
  }, [searchParams]);

  if (!orderNumber) {
    return (
      <>
        <Seo title="Order Tracking" description="Track a Paw Haven order with your order number and email address." noindex />
        <div className="container-x flex flex-col items-center py-16">
          <div className="w-full max-w-md">
            <div className="mb-6 text-center">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-sage text-forest">
                <PackageSearch className="h-7 w-7" aria-hidden="true" />
              </span>
              <h1 className="font-heading text-2xl font-semibold">Track your order</h1>
              <p className="mt-1.5 text-sm text-muted">Enter the order number from your confirmation email and the email address used at checkout.</p>
            </div>
            <form
              className="card space-y-4 p-6"
              onSubmit={(e) => {
                e.preventDefault();
                if (!lookup.number.trim() || !lookup.email.trim()) return;
                navigate(`/order/${encodeURIComponent(lookup.number.trim().toUpperCase())}?email=${encodeURIComponent(lookup.email.trim().toLowerCase())}`);
              }}
            >
              <Field label="Order number" htmlFor="track-number">
                <Input id="track-number" required placeholder="PH-100001" value={lookup.number} onChange={(e) => setLookup({ ...lookup, number: e.target.value })} />
              </Field>
              <Field label="Email address used at checkout" htmlFor="track-email">
                <Input id="track-email" type="email" required placeholder="you@example.com" value={lookup.email} onChange={(e) => setLookup({ ...lookup, email: e.target.value })} />
              </Field>
              <Button type="submit" className="w-full">
                <Search className="h-4 w-4" aria-hidden="true" /> Find my order
              </Button>
              {user ? (
                <p className="text-center text-xs text-muted">
                  Signed in? <Link to="/account?tab=orders" className="font-medium text-forest hover:underline">View all your orders</Link>.
                </p>
              ) : (
                <p className="text-center text-xs text-muted">
                  <Link to="/login" className="font-medium text-forest hover:underline">Sign in</Link> to see all your orders in one place.
                </p>
              )}
            </form>
          </div>
        </div>
      </>
    );
  }

  const status = error as { status?: number; message?: string } | null;
  if (isLoading) return <LoadingBlock label="Loading order..." />;
  if (status?.status === 401 || status?.status === 403) {
    return (
      <>
        <Seo title="Order Tracking" noindex />
        <div className="container-x py-16">
          <div className="mx-auto max-w-md">
            <EmptyState
              icon={<PackageSearch className="h-8 w-8" />}
              title="Confirm your email to view this order"
              description={status.message || 'Enter the email address used at checkout.'}
            />
            <form
              className="card mt-4 space-y-4 p-6"
              onSubmit={(e) => {
                e.preventDefault();
                setSearchParams({ email: emailParam.toLowerCase() });
                void refetch();
              }}
            >
              <Field label={`Email for order ${orderNumber}`} htmlFor="order-email">
                <Input id="order-email" type="email" required value={emailParam} onChange={(e) => setSearchParams({ email: e.target.value })} />
              </Field>
              <Button type="submit" className="w-full">
                View order
              </Button>
            </form>
          </div>
        </div>
      </>
    );
  }
  if (error || !order) {
    return (
      <div className="container-x py-16">
        <EmptyState icon={<XCircle className="h-8 w-8" />} title="Order not found" description={error ? errorMessage(error) : 'Check the order number and try again.'} action={<Link to="/order" className={buttonClass('primary')}>Try another order</Link>} />
      </div>
    );
  }

  const isOwner = !!user && (user.role !== 'customer' || order.userId === user.id);
  const canPay = order.status === 'pending_payment' && order.paymentStatus === 'unpaid' && !!user && order.userId === user.id;
  const canCancel = order.status === 'pending_payment' && !!user && (order.userId === user.id || user.role !== 'customer');
  const progress = progressIndex(order);
  const terminal = ['cancelled', 'refunded'].includes(order.status);

  async function verifyPayment() {
    setBusy('verify');
    setActionMessage(null);
    try {
      const res = await api<{ paid: boolean; message: string }>(`/api/orders/${order!.orderNumber}/verify-payment`, {
        method: 'POST',
        headers: emailParam ? { 'x-order-email': emailParam } : {},
      });
      setActionMessage({ tone: res.paid ? 'success' : 'info', text: res.message });
      await refetch();
    } catch (err) {
      setActionMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy('');
    }
  }

  async function payNow() {
    setBusy('pay');
    setActionMessage(null);
    try {
      const res = await api<{ paymentUrl: string }>(`/api/orders/${order!.orderNumber}/pay`, { method: 'POST' });
      window.location.href = res.paymentUrl;
    } catch (err) {
      setActionMessage({ tone: 'error', text: errorMessage(err) });
      setBusy('');
    }
  }

  async function cancel() {
    if (!window.confirm('Cancel this order and release the held stock?')) return;
    setBusy('cancel');
    setActionMessage(null);
    try {
      await api(`/api/orders/${order!.orderNumber}/cancel`, { method: 'POST' });
      setActionMessage({ tone: 'success', text: 'Your order was cancelled. No payment was taken.' });
      await refetch();
    } catch (err) {
      setActionMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy('');
    }
  }

  async function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    setBusy('return');
    setActionMessage(null);
    try {
      const res = await api<{ message: string }>('/api/account/returns', { method: 'POST', body: { orderNumber: order!.orderNumber, reason: returnReason } });
      setActionMessage({ tone: 'success', text: res.message });
      setShowReturn(false);
      setReturnReason('');
    } catch (err) {
      setActionMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <Seo title={`Order ${order.orderNumber}`} noindex />
      <div className="container-x py-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-orange-dark">Order tracking</p>
            <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight">Order {order.orderNumber}</h1>
            <p className="mt-1 text-sm text-muted">Placed {formatDate(order.createdAt, true)} · {FULFILLMENT_LABELS[order.fulfillmentMethod || ''] || 'Online order'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge className={STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status] || order.status}</Badge>
            <Badge className={STATUS_TONES[order.paymentStatus]}>{PAYMENT_STATUS_LABELS[order.paymentStatus] || order.paymentStatus}</Badge>
            {order.fulfillmentMethod ? <Badge tone="sage">{FULFILLMENT_LABELS[order.fulfillmentMethod] || order.fulfillmentMethod}</Badge> : null}
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {actionMessage ? <Alert tone={actionMessage.tone}>{actionMessage.text}</Alert> : null}
          {data?.paymentNote && order.paymentStatus === 'unpaid' && order.status === 'pending_payment' ? <Alert tone="warning">{data.paymentNote}</Alert> : null}
          {order.status === 'pending_payment' ? (
            <Alert tone="warning" title="Waiting for payment confirmation">
              This order is not paid yet. {order.reservationExpiresAt ? `Stock is held until ${formatDate(order.reservationExpiresAt, true)}.` : ''} We mark orders as Paid only after the payment provider confirms the payment.
            </Alert>
          ) : null}
          {order.status === 'cancelled' ? <Alert tone="info">This order was cancelled. Held stock was released{order.paymentStatus === 'paid' ? ' and a refund is being handled by the store.' : '. No payment was taken.'}</Alert> : null}
          {order.status === 'refunded' ? <Alert tone="info">This order was refunded ({formatMoney(order.refundedCents)}). Card refunds can take 5–10 business days to appear.</Alert> : null}
        </div>

        {!terminal ? (
          <section className="card mt-6 p-6" aria-label="Order progress">
            <h2 className="font-heading text-lg font-semibold">Progress</h2>
            <ol className="mt-5 grid gap-4 sm:grid-cols-5">
              {FLOW_ONLINE.map((step, i) => {
                const done = i <= progress;
                const current = i === progress;
                return (
                  <li key={step.key} className="flex items-start gap-2.5">
                    {done ? <CheckCircle2 className={`mt-0.5 h-5 w-5 shrink-0 ${current ? 'text-orange-dark' : 'text-forest'}`} aria-hidden="true" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-charcoal/25" aria-hidden="true" />}
                    <div>
                      <p className={`text-sm font-medium ${done ? 'text-charcoal' : 'text-muted'}`}>{step.label}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
            {order.tracking.number ? (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-sage/60 p-4 text-sm">
                <Truck className="mt-0.5 h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
                <div>
                  <p className="font-medium text-charcoal">
                    Tracking number: {order.tracking.number} {order.tracking.carrier ? `(${order.tracking.carrier})` : ''}
                  </p>
                  <p className="text-xs text-muted">Added by the Paw Haven team. Live carrier scans appear here only when a carrier integration is connected.</p>
                </div>
              </div>
            ) : null}
            {order.status === 'shipped' || order.status === 'in_transit' || order.status === 'delivered' ? (
              <p className="mt-3 text-xs text-muted">
                Delivery dates shown by the store are estimates. Carrier events and carrier delivery estimates are shown only when received from a connected carrier integration.
              </p>
            ) : null}
          </section>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-6">
            <section className="card p-6">
              <h2 className="font-heading text-lg font-semibold">Items</h2>
              <ul className="mt-4 divide-y divide-charcoal/8">
                {order.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                    <div>
                      <p className="font-medium text-charcoal">{item.name}</p>
                      <p className="text-xs text-muted">SKU {item.sku} · Qty {item.quantity} × {formatMoney(item.unitPriceCents)}</p>
                      {item.lineDiscountCents > 0 ? <p className="text-xs text-forest">Line discount –{formatMoney(item.lineDiscountCents)}</p> : null}
                    </div>
                    <span className="font-semibold">{formatMoney(item.lineTotalCents)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card p-6">
              <h2 className="font-heading text-lg font-semibold">Order history</h2>
              <ol className="mt-4 space-y-4">
                {order.events.map((ev) => (
                  <li key={ev.id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-forest" aria-hidden="true" />
                    <div>
                      <p className="text-charcoal">{ev.message}</p>
                      <p className="text-xs text-muted">
                        {formatDate(ev.createdAt, true)}
                        {ev.by ? ` · ${ev.by}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {order.refunds.length > 0 ? (
              <section className="card p-6">
                <h2 className="font-heading text-lg font-semibold">Refunds</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {order.refunds.map((r) => (
                    <li key={r.id} className="flex flex-wrap justify-between gap-2 border-b border-charcoal/5 pb-2">
                      <span>
                        {formatMoney(r.amountCents)} · {r.reason || 'Refund'}
                        {r.restock ? ' · stock restocked' : ''}
                      </span>
                      <span className="text-xs text-muted">{formatDate(r.createdAt, true)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {isOwner && order.status === 'delivered' ? (
              <section className="card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-lg font-semibold">Need to return something?</h2>
                    <p className="mt-1 text-sm text-muted">You can request a return within 30 days of delivery. See the return policy for conditions.</p>
                  </div>
                  <Button variant="outline" onClick={() => setShowReturn(!showReturn)}>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" /> {showReturn ? 'Close' : 'Request a return'}
                  </Button>
                </div>
                {showReturn ? (
                  <form onSubmit={submitReturn} className="mt-4 space-y-3">
                    <Field label="Reason for the return" htmlFor="return-reason">
                      <textarea id="return-reason" className="field-input min-h-24" required minLength={10} maxLength={1000} value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="Tell us what happened and which items you want to return." />
                    </Field>
                    <Button type="submit" loading={busy === 'return'}>
                      Submit return request
                    </Button>
                  </form>
                ) : null}
              </section>
            ) : null}
          </div>

          <aside className="h-fit space-y-6">
            <section className="card p-6">
              <h2 className="font-heading text-lg font-semibold">Payment summary</h2>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(order.subtotalCents)}</dd></div>
                {order.discountCents > 0 ? <div className="flex justify-between text-forest"><dt>Discount{order.discountCode ? ` (${order.discountCode})` : ''}</dt><dd>–{formatMoney(order.discountCents)}</dd></div> : null}
                {order.loyaltyDiscountCents > 0 ? <div className="flex justify-between text-forest"><dt>Loyalty redemption ({order.loyaltyPointsRedeemed} pts)</dt><dd>–{formatMoney(order.loyaltyDiscountCents)}</dd></div> : null}
                <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd>{order.shippingCents === 0 ? 'Free' : formatMoney(order.shippingCents)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Sales tax{order.taxRateBps > 0 ? ` (${(order.taxRateBps / 100).toFixed(2)}%)` : ''}</dt><dd>{formatMoney(order.taxCents)}</dd></div>
                <div className="flex justify-between border-t border-charcoal/8 pt-2.5 font-heading text-lg font-semibold"><dt>Total</dt><dd className="text-forest">{formatMoney(order.totalCents)}</dd></div>
                {order.refundedCents > 0 ? <div className="flex justify-between text-xs text-muted"><dt>Refunded</dt><dd>–{formatMoney(order.refundedCents)}</dd></div> : null}
              </dl>
              {order.taxNote ? <p className="mt-3 rounded-xl bg-sage/60 p-3 text-xs text-charcoal/75">{order.taxNote}</p> : null}
              {order.paymentMethod ? <p className="mt-3 text-xs text-muted">Payment method: {order.paymentMethod}</p> : null}
              {order.loyaltyPointsEarned > 0 ? <p className="mt-1 text-xs text-forest">You earned {order.loyaltyPointsEarned} loyalty points on this order.</p> : null}
            </section>

            <section className="card p-6">
              <h2 className="font-heading text-lg font-semibold">Details</h2>
              <div className="mt-3 space-y-2 text-sm text-charcoal/80">
                <p><span className="text-muted">Customer:</span> {order.customer.name}</p>
                {order.shipping.line1 ? (
                  <p>
                    <span className="text-muted">Ship to:</span> {order.shipping.line1}
                    {order.shipping.line2 ? `, ${order.shipping.line2}` : ''}, {order.shipping.city}, {order.shipping.state} {order.shipping.zip}
                  </p>
                ) : null}
                {order.deliveryInstructions ? <p><span className="text-muted">Instructions:</span> {order.deliveryInstructions}</p> : null}
                {order.paidAt ? <p><span className="text-muted">Paid:</span> {formatDate(order.paidAt, true)}</p> : null}
                {order.cancelledAt ? <p><span className="text-muted">Cancelled:</span> {formatDate(order.cancelledAt, true)}</p> : null}
              </div>
              {order.status === 'pending_payment' ? (
                <div className="mt-5 space-y-2">
                  {canPay ? (
                    <Button onClick={payNow} loading={busy === 'pay'} className="w-full">
                      Pay now with Stripe
                    </Button>
                  ) : null}
                  <Button variant="outline" onClick={verifyPayment} loading={busy === 'verify'} className="w-full">
                    <Clock className="h-4 w-4" aria-hidden="true" /> Check payment status
                  </Button>
                  {canCancel ? (
                    <Button variant="ghost" onClick={cancel} loading={busy === 'cancel'} className="w-full text-red-600">
                      Cancel order
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {!user ? (
                <p className="mt-4 text-xs text-muted">
                  <Link to={`/login?next=/order/${order.orderNumber}`} className="font-medium text-forest hover:underline">Sign in</Link> to manage this order from your account.
                </p>
              ) : null}
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}

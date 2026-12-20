import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, CreditCard, Gift, Lock, MapPin, Truck } from 'lucide-react';
import { Seo } from '../components/Seo';
import { Alert, Button, EmptyState, Field, Input, LoadingBlock, Select, Textarea, buttonClass } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api, errorMessage } from '../lib/api';
import { US_STATES, formatMoney } from '../lib/format';
import type { CartView, OrderView, ShippingOption } from '../lib/types';

interface QuoteResponse {
  cart: CartView;
  loyalty: { enabled: boolean; points: number; redeemPointsPerDollar: number; minRedeemPoints: number; maxRedeemPoints: number; expiryDays: number };
}

interface OrderResponse {
  order: OrderView;
  paymentUrl: string | null;
  paymentNote: string;
}

const METHOD_ICONS: Record<string, typeof Truck> = { home_delivery: Truck, local_delivery: MapPin };

export default function Checkout() {
  const { user } = useAuth();
  const { refresh } = useCart();
  const navigate = useNavigate();
  const [contact, setContact] = useState({ name: user?.name || '', email: user?.email || '', phone: user?.phone || '' });
  const [address, setAddress] = useState({ line1: '', line2: '', city: '', state: 'CA', zip: '' });
  const [method, setMethod] = useState<string>('');
  const [instructions, setInstructions] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [addresses, setAddresses] = useState<{ id: number; label: string; full_name: string; phone: string | null; line1: string; line2: string | null; city: string; state: string; zip: string; is_default: number }[]>([]);

  useEffect(() => {
    if (user) {
      api<{ addresses: typeof addresses }>('/api/account/addresses')
        .then((res) => {
          setAddresses(res.addresses);
          const def = res.addresses.find((a) => a.is_default) || res.addresses[0];
          if (def) {
            setAddress({ line1: def.line1, line2: def.line2 || '', city: def.city, state: def.state, zip: def.zip });
            if (!contact.phone && def.phone) setContact((c) => ({ ...c, phone: def.phone || '' }));
          }
        })
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Every order is shipped or delivered. There is no pickup option.
  const isDelivery = true;
  const quoteBody = useMemo(
    () => ({
      fulfillmentMethod: method || null,
      // Send the address only when it is complete. An empty draft address would fail server validation.
      address: address.line1.trim().length >= 3 && address.city.trim() && address.zip.trim() ? { line1: address.line1, line2: address.line2, city: address.city, state: address.state, zip: address.zip } : null,
    }),
    [method, address],
  );

  const { data: quote, isLoading, error: quoteError, refetch: refetchQuote } = useQuery({
    queryKey: ['checkout-quote', quoteBody],
    queryFn: () => api<QuoteResponse>('/api/orders/checkout/quote', { method: 'POST', body: quoteBody }),
  });

  const cart = quote?.cart ?? null;
  const lines = cart?.lines ?? [];
  const pricing = cart?.pricing;
  const options: ShippingOption[] = pricing?.shippingOptions ?? [];
  const loyalty = quote?.loyalty;

  // Pick the first available option automatically once we know what is available.
  useEffect(() => {
    if (!method && options.length > 0) {
      const first = options.find((o) => o.available);
      if (first) setMethod(first.method);
    }
  }, [options, method]);

  const pointsValueCents = loyalty && loyalty.redeemPointsPerDollar > 0 ? Math.floor((redeemPoints * 100) / loyalty.redeemPointsPerDollar) : 0;
  const maxRedeem = loyalty?.enabled && user ? Math.min(loyalty.maxRedeemPoints, loyalty.points) : 0;

  async function submitOrder(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!method) {
      setError('Choose a delivery option.');
      return;
    }
    if (!address.line1 || !address.city || !address.state || !address.zip) {
      setError('Enter your complete shipping address.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<OrderResponse>('/api/orders', {
        method: 'POST',
        body: {
          contact,
          fulfillmentMethod: method,
          address,
          deliveryInstructions: instructions || null,
          redeemPoints: redeemPoints > 0 ? redeemPoints : 0,
        },
      });
      await refresh();
      if (res.paymentUrl) {
        window.location.href = res.paymentUrl;
        return;
      }
      navigate(`/order/${res.order.orderNumber}?new=1`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (isLoading && !cart) return <LoadingBlock label="Preparing checkout..." />;

  // Show the real problem instead of an empty-cart message when the price request fails.
  if (quoteError) {
    return (
      <div className="container-x py-16">
        <Seo title="Checkout" noindex />
        <div className="mx-auto max-w-md space-y-4">
          <Alert tone="error" title="We could not prepare your checkout">
            {errorMessage(quoteError)}
          </Alert>
          <p className="text-sm text-muted">Your cart is not cleared. Reload this page or open the cart to review the items.</p>
          <div className="flex gap-2">
            <Button type="button" onClick={() => void refetchQuote()}>
              Try again
            </Button>
            <Link to="/cart" className={buttonClass('outline')}>
              Open cart
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!cart || lines.length === 0) {
    return (
      <div className="container-x py-16">
        <Seo title="Checkout" noindex />
        <EmptyState title="Your cart is empty" description="Add products to your cart before checkout." action={<Link to="/shop" className={buttonClass('primary')}>Shop products</Link>} />
      </div>
    );
  }

  return (
    <>
      <Seo title="Checkout" description="Complete your Paw Haven order." noindex />
      <div className="container-x py-10">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-charcoal">Checkout</h1>
        <p className="mt-1 text-sm text-muted">All fields are required unless marked optional. Prices are in USD.</p>

        <form onSubmit={submitOrder} className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]" noValidate>
          <div className="space-y-6">
            {quoteError ? <Alert tone="error">{errorMessage(quoteError)}</Alert> : null}
            {cart.message ? <Alert tone="warning">{cart.message}</Alert> : null}
            {error ? <Alert tone="error">{error}</Alert> : null}

            <section className="card p-6">
              <h2 className="font-heading text-lg font-semibold">1. Contact details</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="co-name">
                  <Input id="co-name" required autoComplete="name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
                </Field>
                <Field label="Email address" htmlFor="co-email" hint="Order updates and receipts are sent here.">
                  <Input id="co-email" type="email" required autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
                </Field>
                <Field label="Phone number" htmlFor="co-phone" className="sm:col-span-2">
                  <Input id="co-phone" type="tel" required autoComplete="tel" placeholder="e.g. (555) 010-3000" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
                </Field>
              </div>
            </section>

            <section className="card p-6">
              <h2 className="font-heading text-lg font-semibold">2. Delivery method and address</h2>
              <div className="mt-4 space-y-3" role="radiogroup" aria-label="Fulfillment method">
                {options.map((opt) => {
                  const Icon = METHOD_ICONS[opt.method] || Truck;
                  return (
                    <label key={opt.method} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${method === opt.method ? 'border-forest bg-sage/50' : 'border-charcoal/12 bg-white'} ${!opt.available ? 'cursor-not-allowed opacity-60' : ''}`}>
                      <input type="radio" name="fulfillment" value={opt.method} checked={method === opt.method} onChange={() => setMethod(opt.method)} disabled={!opt.available} className="mt-1 h-4 w-4 accent-forest" />
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
                      <span className="flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-charcoal">{opt.label}</span>
                          <span className="text-sm font-semibold text-forest">{opt.available ? (opt.costCents === 0 ? 'Free' : formatMoney(opt.costCents)) : 'Not available'}</span>
                        </span>
                        {opt.etaMinDays !== null && opt.etaMaxDays !== null && opt.available ? (
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Estimated {opt.etaMinDays === 0 ? 'same day' : `${opt.etaMinDays}–${opt.etaMaxDays} business days`} (store estimate, not a carrier promise)
                          </span>
                        ) : null}
                        {opt.note ? <span className="mt-1 block text-xs text-muted">{opt.note}</span> : null}
                      </span>
                    </label>
                  );
                })}
              </div>

              {isDelivery ? (
                <div className="mt-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-base font-semibold">Shipping address</h3>
                    {addresses.length > 0 ? (
                      <Select
                        aria-label="Use a saved address"
                        className="w-auto max-w-64 text-xs"
                        defaultValue=""
                        onChange={(e) => {
                          const a = addresses.find((x) => String(x.id) === e.target.value);
                          if (a) {
                            setAddress({ line1: a.line1, line2: a.line2 || '', city: a.city, state: a.state, zip: a.zip });
                            setContact((c) => ({ ...c, name: c.name || a.full_name, phone: c.phone || a.phone || '' }));
                          }
                        }}
                      >
                        <option value="">Use a saved address...</option>
                        {addresses.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}: {a.line1}, {a.city}, {a.state} {a.zip}
                          </option>
                        ))}
                      </Select>
                    ) : null}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Street address" htmlFor="co-line1" className="sm:col-span-2">
                      <Input id="co-line1" required autoComplete="address-line1" value={address.line1} onChange={(e) => setAddress({ ...address, line1: e.target.value })} />
                    </Field>
                    <Field label="Apartment, suite, etc. (optional)" htmlFor="co-line2" className="sm:col-span-2">
                      <Input id="co-line2" autoComplete="address-line2" value={address.line2} onChange={(e) => setAddress({ ...address, line2: e.target.value })} />
                    </Field>
                    <Field label="City" htmlFor="co-city">
                      <Input id="co-city" required autoComplete="address-level2" value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="State" htmlFor="co-state">
                        <Select id="co-state" required autoComplete="address-level1" value={address.state} onChange={(e) => setAddress({ ...address, state: e.target.value })}>
                          {US_STATES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="ZIP code" htmlFor="co-zip">
                        <Input id="co-zip" required autoComplete="postal-code" inputMode="numeric" placeholder="90001" value={address.zip} onChange={(e) => setAddress({ ...address, zip: e.target.value })} />
                      </Field>
                    </div>
                  </div>
                </div>
              ) : null}

              <Field label="Delivery instructions (optional)" htmlFor="co-instructions" className="mt-5">
                <Textarea id="co-instructions" placeholder="Gate code, safe drop location, or product variation choices such as collar size." value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={500} />
              </Field>
            </section>

            {loyalty?.enabled && user ? (
              <section className="card p-6">
                <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
                  <Gift className="h-5 w-5 text-forest" aria-hidden="true" /> 3. Paw Haven Rewards
                </h2>
                <p className="mt-1.5 text-sm text-muted">
                  You have <strong className="text-charcoal">{loyalty.points} points</strong>. Redeem {loyalty.redeemPointsPerDollar} points for $1 off. Minimum redemption: {loyalty.minRedeemPoints} points. Points from refunded orders are reversed.
                </p>
                {maxRedeem >= loyalty.minRedeemPoints ? (
                  <div className="mt-4 max-w-sm">
                    <Field label="Points to redeem" htmlFor="co-points" hint={`Maximum usable on this order: ${maxRedeem} points. Enter 0 to keep your points.`}>
                      <Input id="co-points" type="number" min={0} max={loyalty.points} step={1} value={redeemPoints} onChange={(e) => setRedeemPoints(Math.max(0, Math.min(loyalty.points, Number(e.target.value) || 0)))} />
                    </Field>
                    {redeemPoints > 0 ? (
                      <p className="mt-1 text-xs font-medium text-forest">
                        {redeemPoints >= loyalty.minRedeemPoints
                          ? `Estimated loyalty discount: ${formatMoney(Math.min(pointsValueCents, (pricing?.subtotalCents ?? 0) - (pricing?.discountCents ?? 0)))}. The final amount is confirmed when you place the order.`
                          : `Minimum redemption is ${loyalty.minRedeemPoints} points.`}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-muted">You need at least {loyalty.minRedeemPoints} usable points to redeem on this order.</p>
                )}
              </section>
            ) : null}
          </div>

          <aside className="h-fit rounded-2xl border border-charcoal/8 bg-white p-6 lg:sticky lg:top-28" aria-label="Order summary">
            <h2 className="font-heading text-lg font-semibold">Order summary</h2>
            <ul className="mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
              {lines.map((l) => (
                <li key={l.productId} className="flex items-center gap-3 text-sm">
                  {l.image ? <img src={l.image} alt="" className="h-12 w-12 rounded-lg object-cover" /> : null}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-medium text-charcoal">{l.name}</p>
                    <p className="text-xs text-muted">Qty {l.quantity}</p>
                  </div>
                  <span className="text-xs font-semibold">{formatMoney(l.lineTotalCents)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-2 border-t border-charcoal/8 pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd>{formatMoney(pricing?.subtotalCents)}</dd>
              </div>
              {(pricing?.discountCents ?? 0) > 0 ? (
                <div className="flex justify-between text-forest">
                  <dt>Discount{pricing?.discountLabel ? ` (${pricing.discountLabel})` : ''}</dt>
                  <dd>–{formatMoney(pricing?.discountCents)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between">
                <dt className="text-muted">Shipping</dt>
                <dd>{method ? (pricing?.shippingCents === 0 ? 'Free' : formatMoney(pricing?.shippingCents)) : '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">
                  Sales tax
                  {pricing && pricing.taxRateBps > 0 ? <span className="ml-1 text-xs">({(pricing.taxRateBps / 100).toFixed(2)}%)</span> : null}
                </dt>
                <dd>{formatMoney(pricing?.taxCents)}</dd>
              </div>
              <div className="flex justify-between border-t border-charcoal/8 pt-2.5 font-heading text-lg font-semibold">
                <dt>Total</dt>
                <dd className="text-forest">{formatMoney(pricing?.totalCents)}</dd>
              </div>
            </dl>
            {redeemPoints > 0 ? <p className="mt-2 text-xs text-muted">Loyalty redemption is applied when you place the order and may change the total.</p> : null}
            {pricing?.taxNote ? (
              <p className={`mt-3 rounded-xl p-3 text-xs ${pricing.taxRateBps === 0 ? 'bg-orange/10 text-charcoal' : 'bg-sage/60 text-charcoal/75'}`}>{pricing.taxNote}</p>
            ) : null}
            <Button type="submit" size="lg" loading={busy} className="mt-5 w-full">
              {busy ? 'Placing order...' : 'Place order'}
            </Button>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" aria-hidden="true" />
              Placing the order holds stock for 30 minutes. If online card payment is not available, the order stays in Pending Payment and no money is taken.
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
              <CreditCard className="h-3.5 w-3.5 text-forest" aria-hidden="true" /> Card payments are processed by Stripe. Paw Haven never stores raw card details.
            </p>
            <p className="mt-3 text-center text-xs text-muted">
              By placing this order you agree to the <Link to="/terms" className="font-medium text-forest hover:underline">Terms</Link> and <Link to="/returns" className="font-medium text-forest hover:underline">Return Policy</Link>.
            </p>
          </aside>
        </form>
      </div>
    </>
  );
}

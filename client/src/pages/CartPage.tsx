import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2, Truck } from 'lucide-react';
import { Seo } from '../components/Seo';
import { Alert, Button, EmptyState, Input, LoadingBlock, buttonClass } from '../components/ui';
import { useCart } from '../context/CartContext';
import { errorMessage } from '../lib/api';
import { formatMoney } from '../lib/format';

export default function CartPage() {
  const { cart, loading, setQuantity, remove, applyDiscount, clear } = useCart();
  const [code, setCode] = useState(cart?.discountCode || '');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function handleQty(productId: number, quantity: number) {
    setBusy(`qty-${productId}`);
    setMessage(null);
    try {
      await setQuantity(productId, quantity);
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  async function handleRemove(productId: number) {
    setBusy(`rm-${productId}`);
    setMessage(null);
    try {
      await remove(productId);
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  async function handleDiscount(e: React.FormEvent) {
    e.preventDefault();
    setBusy('discount');
    setMessage(null);
    try {
      const res = await applyDiscount(code.trim() || null);
      setMessage({ tone: 'success', text: res.message || 'Discount updated.' });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  async function handleClear() {
    if (!window.confirm('Remove all items from your cart?')) return;
    setBusy('clear');
    try {
      await clear();
      setMessage(null);
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <LoadingBlock label="Loading your cart..." />;

  const lines = cart?.lines ?? [];
  const pricing = cart?.pricing;

  return (
    <>
      <Seo title="Your Cart" description="Review the items in your Paw Haven cart before checkout." noindex />
      <div className="container-x py-10">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-charcoal">Your cart</h1>
        <p className="mt-1 text-sm text-muted">Prices are in USD. Shipping, tax and loyalty rewards are confirmed at checkout.</p>

        {lines.length === 0 ? (
          <div className="mt-8">
            <EmptyState
              icon={<ShoppingBag className="h-8 w-8" />}
              title="Your cart is empty"
              description="Explore our catalog for food, toys, accessories and essentials for your pets."
              action={
                <Link to="/shop" className={buttonClass('primary')}>
                  Start shopping <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
            <section className="space-y-4" aria-label="Cart items">
              {cart?.message ? <Alert tone="warning">{cart.message}</Alert> : null}
              {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
              {lines.map((line) => (
                <div key={line.productId} className="card flex gap-4 p-4">
                  <Link to={`/product/${line.slug}`} className="shrink-0">
                    {line.image ? (
                      <img src={line.image} alt={line.name} className="h-24 w-24 rounded-xl object-cover sm:h-28 sm:w-28" />
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-xl bg-sage text-xs text-muted sm:h-28 sm:w-28">No image</div>
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link to={`/product/${line.slug}`} className="line-clamp-2 font-heading font-medium text-charcoal hover:text-forest">
                          {line.name}
                        </Link>
                        <p className="mt-0.5 text-xs text-muted">SKU: {line.sku}</p>
                        <p className="mt-1 text-sm">
                          {formatMoney(line.unitPriceCents)} each
                          {line.listPriceCents > line.unitPriceCents ? <span className="ml-2 text-xs text-muted line-through">{formatMoney(line.listPriceCents)}</span> : null}
                        </p>
                        {line.automaticDiscountNames.length > 0 ? (
                          <p className="mt-1 text-xs font-medium text-forest">Promotion applied: {line.automaticDiscountNames.join(', ')} (–{formatMoney(line.lineDiscountCents)})</p>
                        ) : null}
                        {line.quantity >= line.stockAvailable ? <p className="mt-1 text-xs text-orange-dark">You have reached the available stock ({line.stockAvailable}).</p> : null}
                      </div>
                      <button type="button" onClick={() => handleRemove(line.productId)} disabled={busy === `rm-${line.productId}`} className="rounded-full p-2 text-muted hover:bg-red-50 hover:text-red-600" aria-label={`Remove ${line.name} from cart`}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-3">
                      <div className="flex items-center rounded-full border border-charcoal/15 bg-white">
                        <button type="button" className="p-2.5 hover:text-forest disabled:opacity-40" onClick={() => handleQty(line.productId, line.quantity - 1)} disabled={busy !== null || line.quantity <= 1} aria-label={`Decrease quantity of ${line.name}`}>
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-8 text-center text-sm font-semibold" aria-live="polite">{line.quantity}</span>
                        <button type="button" className="p-2.5 hover:text-forest disabled:opacity-40" onClick={() => handleQty(line.productId, line.quantity + 1)} disabled={busy !== null || line.quantity >= line.stockAvailable} aria-label={`Increase quantity of ${line.name}`}>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="font-heading text-lg font-semibold text-forest">{formatMoney(line.lineTotalCents)}</p>
                    </div>
                  </div>
                </div>
              ))}
              <div className="flex justify-between">
                <Link to="/shop" className="text-sm font-medium text-forest hover:underline">
                  ← Continue shopping
                </Link>
                <button type="button" onClick={handleClear} disabled={busy === 'clear'} className="text-sm text-muted hover:text-red-600 hover:underline">
                  Clear cart
                </button>
              </div>
            </section>

            <aside className="h-fit rounded-2xl border border-charcoal/8 bg-white p-6 lg:sticky lg:top-28" aria-label="Order summary">
              <h2 className="font-heading text-lg font-semibold">Order summary</h2>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Subtotal ({cart?.itemCount} item{cart?.itemCount === 1 ? '' : 's'})</dt>
                  <dd className="font-medium">{formatMoney(pricing?.subtotalCents)}</dd>
                </div>
                {(pricing?.discountCents ?? 0) > 0 ? (
                  <div className="flex justify-between text-forest">
                    <dt>Discount{pricing?.discountLabel ? ` (${pricing.discountLabel})` : ''}</dt>
                    <dd>–{formatMoney(pricing?.discountCents)}</dd>
                  </div>
                ) : null}
                <div className="flex items-center justify-between border-t border-charcoal/8 pt-2.5 text-base font-semibold">
                  <dt>Estimated merchandise total</dt>
                  <dd className="text-forest">{formatMoney((pricing?.subtotalCents ?? 0) - (pricing?.discountCents ?? 0))}</dd>
                </div>
              </dl>
              <p className="mt-3 flex items-start gap-2 rounded-xl bg-sage/60 p-3 text-xs text-charcoal/75">
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
                Shipping, sales tax and loyalty redemption are calculated at checkout from your address and the store's configured rates.
              </p>

              <form onSubmit={handleDiscount} className="mt-5">
                <label htmlFor="discount-code" className="field-label flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" /> Discount code
                </label>
                <div className="flex gap-2">
                  <Input id="discount-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Enter code" />
                  <Button type="submit" variant="outline" loading={busy === 'discount'} className="shrink-0">
                    Apply
                  </Button>
                </div>
                {cart?.discountCode ? (
                  <button
                    type="button"
                    onClick={async () => {
                      setCode('');
                      try {
                        await applyDiscount(null);
                        setMessage({ tone: 'success', text: 'Discount code removed.' });
                      } catch (err) {
                        setMessage({ tone: 'error', text: errorMessage(err) });
                      }
                    }}
                    className="mt-2 text-xs font-medium text-orange-dark hover:underline"
                  >
                    Remove code “{cart.discountCode}”
                  </button>
                ) : null}
              </form>

              <Link to="/checkout" className={buttonClass('primary', 'lg', 'mt-6 w-full')}>
                Proceed to checkout <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
              <p className="mt-3 text-center text-xs text-muted">Secure checkout. Payment is confirmed by the payment provider before your order is marked paid.</p>
            </aside>
          </div>
        )}
      </div>
    </>
  );
}

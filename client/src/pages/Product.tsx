import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, ChevronRight, Heart, Minus, Package, Plus, RefreshCw, ShieldCheck, Truck } from 'lucide-react';
import { Seo } from '../components/Seo';
import { ProductCard, AddToCartButton } from '../components/ProductCard';
import { Alert, Badge, Button, EmptyState, Field, LoadingBlock, Select, buttonClass } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatMoney, SPECIES_LABELS, CATEGORY_LABELS } from '../lib/format';
import type { ProductSummary } from '../lib/types';

interface DetailResponse {
  product: ProductSummary;
  related: ProductSummary[];
}

export default function Product() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState(1);
  const [selectedVariation, setSelectedVariation] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [frequency, setFrequency] = useState('monthly');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['product', slug],
    queryFn: () => api<DetailResponse>(`/api/products/${slug}`),
  });

  const { data: wishlistData, refetch: refetchWishlist } = useQuery({
    queryKey: ['wishlist'],
    queryFn: () => api<{ items: { id: number }[] }>('/api/account/wishlist'),
    enabled: !!user,
  });

  const product = data?.product;
  const inWishlist = !!wishlistData?.items.some((i) => i.id === product?.id);

  useEffect(() => {
    window.scrollTo(0, 0);
    setQuantity(1);
    setSelectedVariation({});
    setMessage(null);
  }, [slug]);

  useEffect(() => {
    if (product) {
      void api(`/api/products/${product.id}/view`, { method: 'POST' }).catch(() => undefined);
    }
  }, [product]);

  const wishlistMutation = useMutation({
    mutationFn: async () => {
      if (!product) return;
      if (inWishlist) await api(`/api/account/wishlist/${product.id}`, { method: 'DELETE' });
      else await api('/api/account/wishlist', { method: 'POST', body: { productId: product.id } });
    },
    onSuccess: async () => {
      await refetchWishlist();
      setMessage({ tone: 'success', text: inWishlist ? 'Removed from your wishlist.' : 'Saved to your wishlist.' });
    },
    onError: (err) => setMessage({ tone: 'error', text: errorMessage(err) }),
  });

  const subscriptionMutation = useMutation({
    mutationFn: async () => {
      if (!product) return;
      return api('/api/account/subscriptions', { method: 'POST', body: { productId: product.id, quantity, frequency } });
    },
    onSuccess: () => {
      setMessage({ tone: 'success', text: 'Recurring reminder created. You can pause, resume or cancel it from your account. No automatic charge is made; we send a reminder so you can reorder with a new payment.' });
      void queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
    },
    onError: (err) => setMessage({ tone: 'error', text: errorMessage(err) }),
  });

  if (isLoading) return <LoadingBlock label="Loading product..." />;
  if (isError || !product) {
    return (
      <div className="container-x py-16">
        <EmptyState icon={<Package className="h-8 w-8" />} title="Product not found" description="This product may have been removed or the link is incorrect." action={<Link to="/shop" className={buttonClass('primary')}>Back to shop</Link>} />
      </div>
    );
  }

  const maxQty = Math.max(1, Math.min(20, product.stockAvailable));
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku,
    description: product.description,
    image: product.images.map((i) => (i.startsWith('http') ? i : `${window.location.origin}${i}`)),
    brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
    category: product.categoryName,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'USD',
      price: (product.priceCents / 100).toFixed(2),
      availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: window.location.href,
    },
  };

  return (
    <>
      <Seo title={product.name} description={product.description?.slice(0, 160)} image={product.image || '/images/hero.jpg'} type="product" jsonLd={jsonLd} />

      <div className="container-x py-8">
        <nav className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-muted" aria-label="Breadcrumb">
          <Link to="/" className="hover:underline">Home</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <Link to="/shop" className="hover:underline">Shop</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <Link to={`/category/${product.species}`} className="hover:underline">{SPECIES_LABELS[product.species] || product.speciesName}</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="text-charcoal">{product.name}</span>
        </nav>

        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <div className="overflow-hidden rounded-3xl bg-sage/50 ring-1 ring-charcoal/5">
              {product.image ? (
                <img src={product.image} alt={product.name} className="aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square items-center justify-center text-muted">No image available</div>
              )}
            </div>
            {product.images.length > 1 ? (
              <div className="mt-3 flex gap-3">
                {product.images.map((img, i) => (
                  <img key={i} src={img} alt={`${product.name} view ${i + 1}`} className="h-20 w-20 rounded-xl object-cover ring-1 ring-charcoal/10" />
                ))}
              </div>
            ) : null}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="sage">{product.speciesName}</Badge>
              <Badge tone="neutral">{product.categoryName}</Badge>
              {product.isFeatured ? <Badge tone="orange">Featured</Badge> : null}
              {product.discountPercent > 0 ? <Badge tone="orange">Save {product.discountPercent}%</Badge> : null}
            </div>
            <h1 className="mt-3 font-heading text-3xl font-semibold leading-tight tracking-tight text-charcoal sm:text-4xl">{product.name}</h1>
            <p className="mt-1.5 text-sm text-muted">
              {product.brand ? <>Brand: <span className="font-medium text-charcoal">{product.brand}</span> · </> : null}
              SKU: {product.sku}
            </p>

            <div className="mt-5 flex items-end gap-3">
              <span className="font-heading text-3xl font-semibold text-forest">{formatMoney(product.priceCents)}</span>
              {product.listPriceCents > product.priceCents ? <span className="pb-1 text-base text-muted line-through">{formatMoney(product.listPriceCents)}</span> : null}
            </div>
            <p className="mt-2 text-sm">
              {product.inStock ? (
                product.stockAvailable <= 5 ? (
                  <span className="font-medium text-orange-dark">Only {product.stockAvailable} left in stock</span>
                ) : (
                  <span className="font-medium text-forest">In stock ({product.stockAvailable} available)</span>
                )
              ) : (
                <span className="font-medium text-red-600">Out of stock</span>
              )}
            </p>
            <p className="mt-1 text-xs text-muted">Stock count updates as online orders are paid.</p>

            {product.variations && product.variations.length > 0 ? (
              <div className="mt-5 space-y-3">
                {product.variations.map((v) => (
                  <Field key={v.name} label={v.name}>
                    <div className="flex flex-wrap gap-2">
                      {v.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setSelectedVariation((s) => ({ ...s, [v.name]: opt }))}
                          className={`rounded-full border px-4 py-1.5 text-sm ${selectedVariation[v.name] === opt ? 'border-forest bg-forest text-white' : 'border-charcoal/15 bg-white hover:border-forest'}`}
                          aria-pressed={selectedVariation[v.name] === opt}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </Field>
                ))}
                <p className="text-xs text-muted">Tell us your choice in the delivery instructions at checkout. Price is the same for all options.</p>
              </div>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <div className="flex items-center rounded-full border border-charcoal/15 bg-white">
                <button type="button" className="p-3 text-charcoal hover:text-forest disabled:opacity-40" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} aria-label="Decrease quantity">
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="w-10 text-center text-sm font-semibold" aria-live="polite">{quantity}</span>
                <button type="button" className="p-3 text-charcoal hover:text-forest disabled:opacity-40" onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))} disabled={quantity >= maxQty} aria-label="Increase quantity">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <AddToCartButton product={product} quantity={quantity} className="min-w-52 flex-1" />
              {user ? (
                <button
                  type="button"
                  onClick={() => wishlistMutation.mutate()}
                  disabled={wishlistMutation.isPending}
                  aria-label={inWishlist ? 'Remove from wishlist' : 'Save to wishlist'}
                  aria-pressed={inWishlist}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${inWishlist ? 'border-orange bg-orange/20 text-orange-dark' : 'border-charcoal/15 bg-white text-charcoal hover:border-orange'}`}
                >
                  <Heart className={`h-5 w-5 ${inWishlist ? 'fill-orange-dark' : ''}`} aria-hidden="true" />
                </button>
              ) : (
                <Button variant="outline" className="h-12 rounded-full" onClick={() => navigate(`/login?next=/product/${product.slug}`)}>
                  <Heart className="h-5 w-5" aria-hidden="true" /> Sign in to save
                </Button>
              )}
            </div>

            {message ? (
              <Alert tone={message.tone} className="mt-4">
                {message.text}
              </Alert>
            ) : null}

            {product.isSubscriptionEligible ? (
              <div className="mt-6 rounded-2xl border border-forest/15 bg-sage/50 p-5">
                <h2 className="flex items-center gap-2 font-heading text-base font-semibold text-forest-dark">
                  <BellRing className="h-4 w-4" aria-hidden="true" /> Recurring reminder
                </h2>
                <p className="mt-1.5 text-sm text-charcoal/75">
                  Set a reminder to reorder this item. We email you on the renewal date with a one-click reorder link. No automatic charge is made: you confirm payment each time. You can pause, resume or cancel at any time from your account.
                </p>
                {user ? (
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <Field label="Frequency" htmlFor="sub-frequency" className="w-44">
                      <Select id="sub-frequency" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
                        <option value="weekly">Every week</option>
                        <option value="biweekly">Every 2 weeks</option>
                        <option value="monthly">Every month</option>
                      </Select>
                    </Field>
                    <Button variant="primary" onClick={() => subscriptionMutation.mutate()} loading={subscriptionMutation.isPending}>
                      Create reminder
                    </Button>
                  </div>
                ) : (
                  <Link to={`/login?next=/product/${product.slug}`} className={buttonClass('outline', 'sm', 'mt-4')}>
                    Sign in to set a reminder
                  </Link>
                )}
              </div>
            ) : null}

            <div className="mt-8 space-y-5 border-t border-charcoal/10 pt-6 text-sm">
              <div>
                <h2 className="font-heading text-base font-semibold">Description</h2>
                <p className="mt-2 whitespace-pre-line leading-relaxed text-charcoal/80">{product.description}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-white p-4 ring-1 ring-charcoal/8">
                  <Truck className="h-5 w-5 text-forest" aria-hidden="true" />
                  <p className="mt-2 font-medium">Delivery</p>
                  <p className="mt-1 text-xs text-muted">Choose home delivery, or local delivery when it is offered for your ZIP code, at checkout. We do not offer store pickup.</p>
                  <Link to="/shipping" className="mt-1.5 inline-block text-xs font-medium text-forest hover:underline">Shipping details</Link>
                </div>
                <div className="rounded-xl bg-white p-4 ring-1 ring-charcoal/8">
                  <RefreshCw className="h-5 w-5 text-forest" aria-hidden="true" />
                  <p className="mt-2 font-medium">Returns</p>
                  <p className="mt-1 text-xs text-muted">Request a return within 30 days of delivery from your account. Some items may not be eligible.</p>
                  <Link to="/returns" className="mt-1.5 inline-block text-xs font-medium text-forest hover:underline">Return policy</Link>
                </div>
              </div>
              <div className="grid gap-1 text-xs text-muted sm:grid-cols-2">
                {product.weightGrams ? <p>Shipping weight: {product.weightGrams} g</p> : null}
                {product.dimensionsMm && (product.dimensionsMm.length || product.dimensionsMm.width || product.dimensionsMm.height) ? (
                  <p>
                    Dimensions: {product.dimensionsMm.length ?? '—'} × {product.dimensionsMm.width ?? '—'} × {product.dimensionsMm.height ?? '—'} mm
                  </p>
                ) : null}
                <p>Category: {CATEGORY_LABELS[product.category] || product.categoryName} / {product.subcategory.replace(/-/g, ' ')}</p>
                <p className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Product details come from the store catalog. Not medical or veterinary advice.
                </p>
              </div>
            </div>
          </div>
        </div>

        {data && data.related.length > 0 ? (
          <section className="mt-16">
            <div className="mb-6 flex items-end justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-orange-dark">You may also like</p>
                <h2 className="mt-1 text-2xl font-semibold">Related products</h2>
              </div>
              <Link to={`/category/${product.species}`} className="text-sm font-medium text-forest hover:underline">
                More for {SPECIES_LABELS[product.species] || 'pets'}
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
              {data.related.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        ) : null}

        {message && message.tone === 'success' && message.text.includes('wishlist') ? (
          <div className="sr-only" role="status">
            <Check aria-hidden="true" />
          </div>
        ) : null}
      </div>
    </>
  );
}

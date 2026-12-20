import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Award, HeartHandshake, Leaf, PackageCheck, PawPrint, ShieldCheck, ShoppingBag, Sparkles, Truck } from 'lucide-react';
import { Seo } from '../components/Seo';
import { ProductCard } from '../components/ProductCard';
import { Badge, buttonClass, EmptyState, LoadingBlock, SectionHeading } from '../components/ui';
import { api } from '../lib/api';
import { formatMoney, SPECIES_LABELS } from '../lib/format';
import type { HomeData } from '../lib/types';

const REASONS = [
  { icon: Truck, title: 'Online-only, shipped to you', text: 'Every order is packed and shipped to your address. There is no shop counter and no pickup.' },
  { icon: ShieldCheck, title: 'Payments confirmed on our server', text: 'Orders are marked Paid only after the payment provider verifies the payment. A success screen alone never marks an order paid.' },
  { icon: PackageCheck, title: 'Delivery options at checkout', text: 'Choose home delivery, or local delivery when it is offered for your ZIP code. Costs and dates show before you pay.' },
  { icon: HeartHandshake, title: 'Clear policies, real support', text: 'Refund, shipping and privacy policies are published. You can open a support ticket and keep the whole conversation.' },
];

export default function Home() {
  const { data, isLoading, error } = useQuery({ queryKey: ['home'], queryFn: () => api<HomeData>('/api/home') });
  const { data: recData } = useQuery({
    queryKey: ['recommendations'],
    queryFn: () => api<{ items: HomeData['recommendations'] }>('/api/recommendations'),
    staleTime: 60_000,
  });

  if (isLoading) return <LoadingBlock label="Loading Paw Haven..." />;
  if (error || !data) {
    return (
      <div className="container-x py-16">
        <EmptyState title="We could not load the store right now" description="Please check the connection and try again." action={<Link to="/shop" className={buttonClass('primary')}>Go to shop</Link>} />
      </div>
    );
  }

  const store = data.settings.store;
  const recommendations = recData?.items ?? data.recommendations ?? [];
  const loyalty = data.settings.loyalty;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: store.name || 'Paw Haven Pet Store',
      url: window.location.origin,
      logo: `${window.location.origin}/favicon.svg`,
      telephone: store.phone || undefined,
      email: store.email || undefined,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Paw Haven Pet Store',
      url: window.location.origin,
      potentialAction: { '@type': 'SearchAction', target: `${window.location.origin}/shop?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
    },
  ];

  return (
    <>
      <Seo
        title={data.settings.seo.title || 'Paw Haven Pet Store | Pet Food, Supplies and Essentials'}
        description={data.settings.seo.description}
        image={data.settings.seo.ogImage}
        jsonLd={jsonLd}
      />

      {/* Hero */}
      <section className="relative overflow-hidden bg-cream">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sage/70 blur-2xl" aria-hidden="true" />
        <div className="container-x relative grid items-center gap-10 py-12 lg:grid-cols-2 lg:py-20">
          <div>
            <Badge tone="orange" className="mb-5 px-3 py-1">
              <PawPrint className="h-3.5 w-3.5" aria-hidden="true" /> California pet supplies · Online only
            </Badge>
            <h1 className="font-heading text-4xl font-semibold leading-[1.1] tracking-tight text-charcoal sm:text-5xl xl:text-[3.4rem]">
              Everything Your Pets Need. <span className="text-forest">All in One Happy Place.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-charcoal/75 sm:text-lg">
              Discover quality pet food, accessories, toys and everyday essentials for every member of your furry, feathered and aquatic family.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/shop" className={buttonClass('primary', 'lg')}>
                Shop Now <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
              <a href="#collections" className={buttonClass('outline', 'lg')}>
                Explore Our Collections
              </a>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-charcoal/10 pt-6 text-sm">
              <div>
                <dt className="text-muted">Products listed</dt>
                <dd className="font-heading text-2xl font-semibold text-forest">{data.catalogStats.products}</dd>
              </div>
              <div>
                <dt className="text-muted">Pet categories</dt>
                <dd className="font-heading text-2xl font-semibold text-forest">5</dd>
              </div>
              <div>
                <dt className="text-muted">Delivery</dt>
                <dd className="font-heading text-lg font-semibold text-forest">Home delivery</dd>
              </div>
            </dl>
          </div>
          <div className="relative">
            <div className="overflow-hidden rounded-[2rem] shadow-xl ring-1 ring-charcoal/5">
              <img src="/images/hero.jpg" alt="A dog, cat, parrot and aquarium fish together in a bright living room" className="h-full w-full object-cover" width={1392} height={752} />
            </div>
            <div className="absolute -bottom-5 left-4 hidden items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-lg sm:flex">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sage text-forest">
                <Leaf className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="text-sm">
                <p className="font-semibold text-charcoal">For every family member</p>
                <p className="text-muted">Dogs, cats, birds, fish and small pets</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Shop by category */}
      <section id="collections" className="container-x py-16 scroll-mt-24">
        <SectionHeading
          eyebrow="Collections"
          title="Shop by pet"
          description="Pick your companion and go straight to the products made for them."
          action={
            <Link to="/shop" className="inline-flex items-center gap-1.5 text-sm font-medium text-forest hover:underline">
              View all products <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          }
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {data.species.map((c) => (
            <Link key={c.slug} to={`/category/${c.slug}`} className="group relative overflow-hidden rounded-2xl bg-charcoal text-white shadow-sm">
              <img src={c.image} alt={`${c.name} products at Paw Haven`} loading="lazy" className="aspect-[4/5] w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-charcoal/85 via-charcoal/15 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-4">
                <p className="font-heading text-lg font-semibold">{c.name}</p>
                <p className="mt-0.5 text-xs text-white/80">{c.tagline}</p>
                <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-orange">
                  Shop now <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {data.productCategories.map((c) => (
            <Link key={c.slug} to={`/category/${c.slug}`} className="card flex items-center gap-3 p-4 transition-shadow hover:shadow-md">
              <img src={c.image} alt="" className="h-14 w-14 rounded-xl object-cover" loading="lazy" />
              <div>
                <p className="font-heading text-sm font-semibold text-charcoal">{c.name}</p>
                <p className="text-xs text-muted">{c.tagline}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured products */}
      <section className="bg-sage/40 py-16">
        <div className="container-x">
          <SectionHeading
            eyebrow="From our catalog"
            title="Featured products"
            description="A selection of products from the live Paw Haven catalog."
            action={
              <Link to="/shop" className={buttonClass('outline', 'sm')}>
                Shop all products
              </Link>
            }
          />
          {data.featuredProducts.length === 0 ? (
            <EmptyState icon={<ShoppingBag className="h-8 w-8" />} title="No products are listed yet" description="Products added in the admin dashboard will appear here." />
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
              {data.featuredProducts.slice(0, 8).map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Best sellers from real paid sales */}
      {data.bestSellers.length > 0 ? (
        <section className="container-x py-16">
          <SectionHeading eyebrow="Based on real sales" title="Best sellers" description="Ranked by units sold in verified, paid online orders." />
          <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
            {data.bestSellers.slice(0, 4).map((b) => (
              <Link key={b.productId} to={`/product/${b.slug}`} className="card flex gap-4 p-4 transition-shadow hover:shadow-md">
                {b.image ? <img src={b.image} alt="" className="h-20 w-20 rounded-xl object-cover" loading="lazy" /> : null}
                <div className="min-w-0">
                  <p className="line-clamp-2 font-heading text-sm font-medium text-charcoal">{b.name}</p>
                  <p className="mt-1 text-sm font-semibold text-forest">{formatMoney(b.priceCents)}</p>
                  <p className="mt-1 text-xs text-muted">{b.unitsSold} sold</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Recommendations */}
      {recommendations.length > 0 ? (
        <section className="container-x pb-16">
          <SectionHeading
            eyebrow="Picked for you"
            title="Product recommendations"
            description="Recommendations use real catalog products and the reasons below. They are not medical advice."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recommendations.slice(0, 4).map((r) => (
              <Link key={r.productId} to={`/product/${r.slug}`} className="card overflow-hidden transition-shadow hover:shadow-md">
                {r.image ? <img src={r.image} alt="" className="aspect-[16/10] w-full object-cover" loading="lazy" /> : null}
                <div className="p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-orange-dark">{SPECIES_LABELS[r.species] || r.species}</p>
                  <p className="mt-1 line-clamp-1 font-heading text-sm font-medium">{r.name}</p>
                  <p className="mt-1 text-sm font-semibold text-forest">{formatMoney(r.priceCents)}</p>
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-dark" aria-hidden="true" />
                    {r.reason}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Reasons to shop */}
      <section className="bg-forest py-16 text-cream">
        <div className="container-x">
          <div className="mb-10 max-w-2xl">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-widest text-orange">Why Paw Haven</p>
            <h2 className="text-2xl font-semibold sm:text-3xl">Reasons to shop with us</h2>
            <p className="mt-2 text-sm text-cream/75">Clear facts about how our store works. No invented claims, no fake reviews.</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {REASONS.map((r) => (
              <div key={r.title} className="rounded-2xl bg-cream/8 p-5 ring-1 ring-cream/10">
                <r.icon className="h-6 w-6 text-orange" aria-hidden="true" />
                <h3 className="mt-3 font-heading text-base font-semibold text-cream">{r.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-cream/75">{r.text}</p>
              </div>
            ))}
          </div>
          {loyalty.enabled ? (
            <div className="mt-8 flex flex-col items-start gap-4 rounded-2xl bg-cream/8 p-5 ring-1 ring-cream/10 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Award className="mt-0.5 h-6 w-6 shrink-0 text-orange" aria-hidden="true" />
                <div>
                  <p className="font-heading font-semibold text-cream">Paw Haven Rewards</p>
                  <p className="text-sm text-cream/75">
                    Earn {loyalty.earnPointsPerDollar} point{loyalty.earnPointsPerDollar === 1 ? '' : 's'} per $1 on eligible paid purchases. Redeem {loyalty.redeemPointsPerDollar} points for $1 off, from {loyalty.minRedeemPoints} points. Points from refunded orders are reversed. Sign in to see your balance.
                  </p>
                </div>
              </div>
              <Link to="/account?tab=loyalty" className={buttonClass('secondary', 'sm', 'shrink-0')}>
                View rewards
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      {/* How ordering works */}
      <section className="container-x py-16">
        <div className="rounded-[2rem] bg-sage/50 p-8 sm:p-10">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-widest text-orange-dark">Online only</p>
          <h2 className="text-2xl font-semibold sm:text-3xl">How your order reaches you</h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Paw Haven is an online shop. You order and pay here, and we ship the order to your address. There is no walk-in counter and no store pickup.
          </p>
          <ol className="mt-8 grid gap-5 sm:grid-cols-3">
            <li className="rounded-2xl bg-white p-5">
              <span className="font-heading text-sm font-semibold text-orange-dark">Step 1</span>
              <p className="mt-1 font-heading text-base font-semibold">Order online</p>
              <p className="mt-1.5 text-sm text-muted">Add products to your cart and check out as a guest or with your account.</p>
            </li>
            <li className="rounded-2xl bg-white p-5">
              <span className="font-heading text-sm font-semibold text-orange-dark">Step 2</span>
              <p className="mt-1 font-heading text-base font-semibold">We pack it</p>
              <p className="mt-1.5 text-sm text-muted">After payment is confirmed, our team picks and packs the order and adds tracking when it ships.</p>
            </li>
            <li className="rounded-2xl bg-white p-5">
              <span className="font-heading text-sm font-semibold text-orange-dark">Step 3</span>
              <p className="mt-1 font-heading text-base font-semibold">Delivery to your door</p>
              <p className="mt-1.5 text-sm text-muted">Follow the order from your account. Delivery dates at checkout are estimates, not carrier promises.</p>
            </li>
          </ol>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/shipping" className={buttonClass('primary')}>
              Shipping and delivery details
            </Link>
            <Link to="/contact" className={buttonClass('outline')}>
              Contact support
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

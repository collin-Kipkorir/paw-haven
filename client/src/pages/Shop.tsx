import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Filter, PackageSearch, SlidersHorizontal, X } from 'lucide-react';
import { Seo } from '../components/Seo';
import { ProductCard } from '../components/ProductCard';
import { Button, EmptyState, Field, Input, LoadingBlock, Pagination, Select } from '../components/ui';
import { api } from '../lib/api';
import { CATEGORY_LABELS, SPECIES_LABELS, formatMoney, slugToTitle } from '../lib/format';
import type { ProductSummary } from '../lib/types';

const CATEGORY_DESCRIPTIONS: Record<string, string> = {
  dogs: 'Food, treats, toys, beds, collars, leashes, grooming and training accessories for dogs.',
  cats: 'Food, treats, litter, litter boxes, scratching posts, beds, toys and grooming for cats.',
  birds: 'Bird food, cages, perches, toys, feeding accessories and cleaning supplies.',
  fish: 'Fish food, aquariums, filters, water conditioners, lighting, decorations and pumps.',
  'small-pets': 'Food, habitats, bedding, hay, toys and care essentials for small pets.',
  'pet-food': 'Everyday meals, treats, chews and specialty foods for every pet category.',
  'toys-accessories': 'Play, rest, walk, train and explore: toys, beds, collars, cages and aquarium gear.',
  'grooming-hygiene': 'Brushes, shampoos, litter, bedding and cleanup supplies.',
  'health-wellness': 'Supplements, dental care and water care for everyday routines. These products are not medicines.',
};

const CATEGORY_IMAGES: Record<string, string> = {
  dogs: '/images/dog.jpg',
  cats: '/images/cat.jpg',
  birds: '/images/bird.jpg',
  fish: '/images/aquarium.jpg',
  'small-pets': '/images/small-pets.jpg',
  'pet-food': '/images/dog.jpg',
  'toys-accessories': '/images/cat.jpg',
  'grooming-hygiene': '/images/small-pets.jpg',
  'health-wellness': '/images/aquarium.jpg',
};

interface ProductsResponse {
  items: ProductSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  brands: string[];
  priceRangeCents: { min: number; max: number };
}

export default function Shop({ onlyCategory }: { onlyCategory?: 'species' | 'category' }) {
  const params = useParams();
  const categorySlug = params.categorySlug || params.slug || '';
  const [searchParams, setSearchParams] = useSearchParams();

  const filter = useMemo(() => {
    const f = {
      q: searchParams.get('q') || '',
      species: searchParams.get('species') || '',
      category: searchParams.get('category') || '',
      brand: searchParams.get('brand') || '',
      minPrice: searchParams.get('minPrice') || '',
      maxPrice: searchParams.get('maxPrice') || '',
      availability: searchParams.get('availability') || 'all',
      sort: searchParams.get('sort') || 'featured',
      page: Number(searchParams.get('page') || '1') || 1,
    };
    if (categorySlug) {
      if (onlyCategory === 'category' || CATEGORY_LABELS[categorySlug]) f.category = categorySlug;
      else if (SPECIES_LABELS[categorySlug]) f.species = categorySlug;
    }
    return f;
  }, [searchParams, categorySlug, onlyCategory]);

  const apiQuery = useMemo(() => {
    const p = new URLSearchParams();
    p.set('page', String(filter.page));
    p.set('pageSize', '12');
    p.set('sort', filter.sort);
    p.set('availability', filter.availability);
    if (filter.q) p.set('q', filter.q);
    if (filter.species) p.set('species', filter.species);
    if (filter.category) p.set('category', filter.category);
    if (filter.brand) p.set('brand', filter.brand);
    if (filter.minPrice) p.set('minPrice', filter.minPrice);
    if (filter.maxPrice) p.set('maxPrice', filter.maxPrice);
    return p.toString();
  }, [filter]);

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ['products', apiQuery],
    queryFn: () => api<ProductsResponse>(`/api/products?${apiQuery}`),
  });

  const title = categorySlug ? SPECIES_LABELS[categorySlug] || CATEGORY_LABELS[categorySlug] || slugToTitle(categorySlug) : filter.q ? `Search: ${filter.q}` : 'Shop All Products';
  const description = categorySlug ? CATEGORY_DESCRIPTIONS[categorySlug] || `Shop ${title} at Paw Haven Pet Store.` : 'Browse every product in the Paw Haven catalog. Filter by pet category, product category, brand, price and availability.';

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || v === 'all') next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setSearchParams(next);
  }

  const hasFilters = !!(filter.q || filter.brand || filter.minPrice || filter.maxPrice || filter.availability !== 'all' || filter.species || filter.category);

  return (
    <>
      <Seo title={title} description={description} image={categorySlug ? CATEGORY_IMAGES[categorySlug] : '/images/hero.jpg'} />

      <section className="border-b border-charcoal/8 bg-sage/40">
        <div className="container-x flex flex-col gap-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:py-10">
          <div>
            <nav className="mb-2 text-xs text-muted" aria-label="Breadcrumb">
              <Link to="/" className="hover:underline">Home</Link>
              <span className="mx-1.5">/</span>
              <Link to="/shop" className="hover:underline">Shop</Link>
              {categorySlug ? (
                <>
                  <span className="mx-1.5">/</span>
                  <span className="text-charcoal">{title}</span>
                </>
              ) : null}
            </nav>
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted sm:text-base">{description}</p>
          </div>
          {categorySlug && CATEGORY_IMAGES[categorySlug] ? (
            <img src={CATEGORY_IMAGES[categorySlug]} alt="" className="hidden h-24 w-36 rounded-2xl object-cover shadow sm:block" />
          ) : null}
        </div>
      </section>

      <div className="container-x grid gap-8 py-8 lg:grid-cols-[260px_1fr]">
        {/* Filters */}
        <aside className="h-fit rounded-2xl border border-charcoal/8 bg-white p-5 lg:sticky lg:top-28" aria-label="Product filters">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-base font-semibold">
              <SlidersHorizontal className="h-4 w-4 text-forest" aria-hidden="true" /> Filters
            </h2>
            {hasFilters ? (
              <button type="button" onClick={() => setSearchParams({})} className="inline-flex items-center gap-1 text-xs font-medium text-orange-dark hover:underline">
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear
              </button>
            ) : null}
          </div>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              updateParams({ q: String(form.get('q') || '') });
            }}
          >
            <Field label="Search" htmlFor="shop-q">
              <div className="flex gap-2">
                <Input id="shop-q" name="q" type="search" defaultValue={filter.q} placeholder="Food, toys, brand..." key={filter.q} />
                <Button type="submit" size="sm" variant="outline" aria-label="Apply search" className="shrink-0 px-3">
                  <Filter className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </Field>
          </form>

          <div className="mt-4 space-y-4">
            <Field label="Pet category" htmlFor="filter-species">
              <Select id="filter-species" value={filter.species} onChange={(e) => updateParams({ species: e.target.value })}>
                <option value="">All pets</option>
                {Object.entries(SPECIES_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </Field>
            <Field label="Product category" htmlFor="filter-category">
              <Select id="filter-category" value={filter.category} onChange={(e) => updateParams({ category: e.target.value })}>
                <option value="">All categories</option>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </Field>
            <Field label="Brand" htmlFor="filter-brand">
              <Select id="filter-brand" value={filter.brand} onChange={(e) => updateParams({ brand: e.target.value })}>
                <option value="">All brands</option>
                {(data?.brands || []).map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </Select>
            </Field>
            <div>
              <p className="field-label">Price (USD)</p>
              <div className="flex items-center gap-2">
                <Input
                  key={`min-${filter.minPrice}`}
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder={data ? `$${(data.priceRangeCents.min / 100).toFixed(0)}` : 'Min'}
                  aria-label="Minimum price"
                  defaultValue={filter.minPrice}
                  onBlur={(e) => updateParams({ minPrice: e.target.value })}
                />
                <span className="text-muted">–</span>
                <Input
                  key={`max-${filter.maxPrice}`}
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder={data ? `$${(data.priceRangeCents.max / 100).toFixed(0)}` : 'Max'}
                  aria-label="Maximum price"
                  defaultValue={filter.maxPrice}
                  onBlur={(e) => updateParams({ maxPrice: e.target.value })}
                />
              </div>
            </div>
            <Field label="Availability" htmlFor="filter-availability">
              <Select id="filter-availability" value={filter.availability} onChange={(e) => updateParams({ availability: e.target.value })}>
                <option value="all">All products</option>
                <option value="in_stock">In stock</option>
                <option value="out_of_stock">Out of stock</option>
              </Select>
            </Field>
            <Field label="Sort by" htmlFor="filter-sort">
              <Select id="filter-sort" value={filter.sort} onChange={(e) => updateParams({ sort: e.target.value })}>
                <option value="featured">Featured first</option>
                <option value="newest">Newest</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
                <option value="name">Name A–Z</option>
                <option value="best_selling">Best selling</option>
              </Select>
            </Field>
          </div>
        </aside>

        {/* Results */}
        <section aria-label="Products">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
            <p>
              {data ? (
                <>
                  <span className="font-semibold text-charcoal">{data.total}</span> product{data.total === 1 ? '' : 's'} found
                </>
              ) : (
                'Loading products...'
              )}
            </p>
            {filter.q ? (
              <button type="button" onClick={() => updateParams({ q: '' })} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-medium text-forest shadow-sm">
                “{filter.q}” <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {isLoading ? (
            <LoadingBlock label="Loading products..." />
          ) : isError ? (
            <EmptyState title="Products could not be loaded" description="Please refresh the page and try again." />
          ) : !data || data.items.length === 0 ? (
            <EmptyState
              icon={<PackageSearch className="h-8 w-8" />}
              title="No products match these filters"
              description="Try removing a filter or searching for a different word."
              action={
                <Button variant="outline" onClick={() => setSearchParams({})}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              <div className={`grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4 ${isFetching ? 'opacity-70' : ''}`}>
                {data.items.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
              <Pagination page={data.page} totalPages={data.totalPages} onChange={(page) => updateParams({ page: String(page) })} />
              <p className="mt-4 text-center text-xs text-muted">
                Price range in the catalog: {formatMoney(data.priceRangeCents.min)} – {formatMoney(data.priceRangeCents.max)}
              </p>
            </>
          )}
        </section>
      </div>
    </>
  );
}

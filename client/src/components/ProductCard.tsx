import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus, ShoppingCart } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { errorMessage } from '../lib/api';
import { formatMoney, SPECIES_LABELS } from '../lib/format';
import type { ProductSummary } from '../lib/types';
import { Badge, buttonClass, cn } from './ui';

export function ProductCard({ product, showAdd = true }: { product: ProductSummary; showAdd?: boolean }) {
  const { add } = useCart();
  const [state, setState] = useState<'idle' | 'adding' | 'added' | 'error'>('idle');
  const [error, setError] = useState('');

  async function handleAdd(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!product.inStock || state === 'adding') return;
    setState('adding');
    setError('');
    try {
      await add(product.id, 1);
      setState('added');
      window.setTimeout(() => setState('idle'), 1600);
    } catch (err) {
      setError(errorMessage(err));
      setState('error');
    }
  }

  const lowStock = product.inStock && product.stockAvailable <= 5;

  return (
    <article className="group card flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
      <Link to={`/product/${product.slug}`} className="relative block aspect-square overflow-hidden bg-sage/60" aria-label={product.name}>
        {product.image ? (
          <img src={product.image} alt={product.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-muted">No image</div>
        )}
        <div className="absolute left-3 top-3 flex flex-col gap-1.5">
          {product.discountPercent > 0 ? <Badge tone="orange">Save {product.discountPercent}%</Badge> : null}
          {!product.inStock ? <Badge tone="red">Out of stock</Badge> : null}
          {lowStock ? <Badge tone="orange">Only {product.stockAvailable} left</Badge> : null}
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-orange-dark">
          {SPECIES_LABELS[product.species] || product.speciesName}
          {product.brand ? <span className="font-medium text-muted"> · {product.brand}</span> : null}
        </p>
        <Link to={`/product/${product.slug}`} className="line-clamp-2 font-heading text-[15px] font-medium leading-snug text-charcoal hover:text-forest">
          {product.name}
        </Link>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <div>
            <span className="font-heading text-lg font-semibold text-forest">{formatMoney(product.priceCents)}</span>
            {product.listPriceCents > product.priceCents ? <span className="ml-2 text-xs text-muted line-through">{formatMoney(product.listPriceCents)}</span> : null}
          </div>
          {showAdd ? (
            <button
              type="button"
              onClick={handleAdd}
              disabled={!product.inStock || state === 'adding'}
              aria-label={product.inStock ? `Add ${product.name} to cart` : `${product.name} is out of stock`}
              className={cn(
                'flex h-10 w-10 items-center justify-center rounded-full transition-colors',
                !product.inStock ? 'cursor-not-allowed bg-charcoal/10 text-charcoal/40' : state === 'added' ? 'bg-forest text-cream' : 'bg-forest text-white hover:bg-forest-dark',
              )}
            >
              {state === 'added' ? <Check className="h-4 w-4" aria-hidden="true" /> : state === 'adding' ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : product.inStock ? <Plus className="h-4 w-4" aria-hidden="true" /> : <ShoppingCart className="h-4 w-4" aria-hidden="true" />}
            </button>
          ) : null}
        </div>
        {error ? <p className="text-xs text-red-600">{error}</p> : null}
      </div>
    </article>
  );
}

export function AddToCartButton({ product, quantity = 1, className, size = 'lg' }: { product: ProductSummary; quantity?: number; className?: string; size?: 'md' | 'lg' }) {
  const { add } = useCart();
  const [state, setState] = useState<'idle' | 'adding' | 'added'>('idle');
  const [error, setError] = useState('');

  async function handleAdd() {
    if (!product.inStock || state === 'adding') return;
    setState('adding');
    setError('');
    try {
      await add(product.id, quantity);
      setState('added');
      window.setTimeout(() => setState('idle'), 1800);
    } catch (err) {
      setError(errorMessage(err));
      setState('idle');
    }
  }

  return (
    <div className={className}>
      <button type="button" onClick={handleAdd} disabled={!product.inStock || state === 'adding'} className={buttonClass('primary', size, 'w-full')}>
        {state === 'added' ? (
          <>
            <Check className="h-5 w-5" aria-hidden="true" /> Added to cart
          </>
        ) : !product.inStock ? (
          'Out of stock'
        ) : state === 'adding' ? (
          'Adding...'
        ) : (
          <>
            <ShoppingCart className="h-5 w-5" aria-hidden="true" /> Add to cart
          </>
        )}
      </button>
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, Plus, Trash2 } from 'lucide-react';
import { Seo } from '../components/Seo';
import { EmptyState, LoadingBlock, buttonClass } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api, errorMessage } from '../lib/api';
import { formatMoney } from '../lib/format';

interface WishlistItem {
  id: number;
  slug: string;
  name: string;
  image: string | null;
  priceCents: number;
  listPriceCents: number;
  speciesName: string;
  stockAvailable: number;
  inStock: boolean;
  addedAt: string;
}

export default function Wishlist() {
  const { user } = useAuth();
  const { add } = useCart();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['wishlist'],
    queryFn: () => api<{ items: WishlistItem[] }>('/api/account/wishlist'),
    enabled: !!user,
  });

  const removeMutation = useMutation({
    mutationFn: (id: number) => api(`/api/account/wishlist/${id}`, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['wishlist'] }),
    onError: (err) => setMessage({ tone: 'error', text: errorMessage(err) }),
  });

  async function addToCart(id: number) {
    setMessage(null);
    try {
      await add(id, 1);
      setMessage({ tone: 'success', text: 'Added to your cart.' });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  if (!user) {
    return (
      <div className="container-x py-16">
        <Seo title="Wishlist" noindex />
        <EmptyState icon={<Heart className="h-8 w-8" />} title="Sign in to see your wishlist" description="Save products you love and come back to them later." action={<Link to="/login?next=/wishlist" className={buttonClass('primary')}>Sign in</Link>} />
      </div>
    );
  }

  const items = data?.items ?? [];

  return (
    <>
      <Seo title="My Wishlist" description="Products you saved at Paw Haven Pet Store." noindex />
      <div className="container-x py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl font-semibold tracking-tight">My wishlist</h1>
            <p className="mt-1 text-sm text-muted">Saved products. Stock is checked when you add an item to your cart.</p>
          </div>
          <Link to="/shop" className={buttonClass('outline', 'sm')}>Continue shopping</Link>
        </div>

        {message ? <div className={`mt-4 rounded-xl px-4 py-3 text-sm ${message.tone === 'error' ? 'bg-red-50 text-red-800' : 'bg-sage text-forest-dark'}`}>{message.text}</div> : null}

        {isLoading ? (
          <LoadingBlock label="Loading your wishlist..." />
        ) : items.length === 0 ? (
          <div className="mt-8">
            <EmptyState icon={<Heart className="h-8 w-8" />} title="Your wishlist is empty" description="Open a product page and select the heart button to save it here." action={<Link to="/shop" className={buttonClass('primary')}>Browse products</Link>} />
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <article key={item.id} className="card flex flex-col overflow-hidden">
                <Link to={`/product/${item.slug}`} className="block aspect-[4/3] overflow-hidden bg-sage/50">
                  {item.image ? <img src={item.image} alt={item.name} className="h-full w-full object-cover" loading="lazy" /> : null}
                </Link>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-orange-dark">{item.speciesName}</p>
                  <Link to={`/product/${item.slug}`} className="mt-1 line-clamp-2 font-heading font-medium hover:text-forest">
                    {item.name}
                  </Link>
                  <p className="mt-1 text-sm font-semibold text-forest">{formatMoney(item.priceCents)}</p>
                  <p className={`mt-1 text-xs ${item.inStock ? 'text-forest' : 'text-red-600'}`}>{item.inStock ? `${item.stockAvailable} available` : 'Out of stock'}</p>
                  <div className="mt-4 flex items-center gap-2">
                    <button type="button" onClick={() => addToCart(item.id)} disabled={!item.inStock} className={buttonClass('primary', 'sm', 'flex-1')}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add to cart
                    </button>
                    <button type="button" onClick={() => removeMutation.mutate(item.id)} aria-label={`Remove ${item.name} from wishlist`} className="rounded-full border border-charcoal/12 p-2 text-muted hover:border-red-300 hover:text-red-600">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award, BellRing, CheckCircle2, ChevronRight, Heart, Home, MapPin, MessageSquare, Package, PawPrint, Pencil, Plus, RefreshCw, ShieldAlert, ShoppingBag, Trash2, User,
} from 'lucide-react';
import { Seo } from '../components/Seo';
import { Alert, Badge, Button, EmptyState, Field, Input, LoadingBlock, Modal, Select, Textarea, buttonClass } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api, errorMessage } from '../lib/api';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, SPECIES_LABELS, STATUS_TONES, formatDate, formatMoney } from '../lib/format';
import type { AuthUser, Recommendation } from '../lib/types';

const TABS = [
  { key: 'overview', label: 'Overview', icon: Home },
  { key: 'orders', label: 'Orders', icon: Package },
  { key: 'pets', label: 'Pet Profiles', icon: PawPrint },
  { key: 'subscriptions', label: 'Recurring Orders', icon: BellRing },
  { key: 'addresses', label: 'Addresses', icon: MapPin },
  { key: 'loyalty', label: 'Rewards', icon: Award },
  { key: 'returns', label: 'Returns', icon: RefreshCw },
  { key: 'support', label: 'Support', icon: MessageSquare },
  { key: 'profile', label: 'Profile', icon: User },
];

export default function Account() {
  const { user, refreshUser, setUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') || 'overview';

  if (!user) return null;

  return (
    <>
      <Seo title="Customer Dashboard" description="Manage your Paw Haven orders, pet profiles, addresses, rewards and support tickets." noindex />
      <div className="container-x py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-orange-dark">Customer dashboard</p>
            <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight">Hello, {user.name.split(' ')[0]}</h1>
            <p className="mt-1 text-sm text-muted">{user.email} · {user.loyaltyPoints} reward points</p>
          </div>
          <Link to="/shop" className={buttonClass('outline', 'sm')}>
            <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Continue shopping
          </Link>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[240px_1fr]">
          <nav className="h-fit rounded-2xl border border-charcoal/8 bg-white p-2 lg:sticky lg:top-28" aria-label="Account sections">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSearchParams({ tab: t.key })}
                aria-current={tab === t.key ? 'page' : undefined}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${tab === t.key ? 'bg-forest text-white' : 'text-charcoal/80 hover:bg-sage'}`}
              >
                <t.icon className="h-4 w-4" aria-hidden="true" /> {t.label}
              </button>
            ))}
            <Link to="/wishlist" className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-charcoal/80 hover:bg-sage">
              <Heart className="h-4 w-4" aria-hidden="true" /> Wishlist
            </Link>
          </nav>

          <div className="min-w-0">
            {tab === 'overview' ? <OverviewTab user={user} setTab={(t) => setSearchParams({ tab: t })} refreshUser={refreshUser} /> : null}
            {tab === 'orders' ? <OrdersTab /> : null}
            {tab === 'pets' ? <PetsTab /> : null}
            {tab === 'subscriptions' ? <SubscriptionsTab /> : null}
            {tab === 'addresses' ? <AddressesTab /> : null}
            {tab === 'loyalty' ? <LoyaltyTab /> : null}
            {tab === 'returns' ? <ReturnsTab /> : null}
            {tab === 'support' ? <SupportTab /> : null}
            {tab === 'profile' ? <ProfileTab user={user} setUser={setUser} refreshUser={refreshUser} /> : null}
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Overview
interface OverviewData {
  user: AuthUser;
  stats: { orders: number; pets: number; wishlist: number; activeSubscriptions: number; openTickets: number };
  loyalty: { enabled: boolean; points: number; earnPointsPerDollar: number; redeemPointsPerDollar: number; minRedeemPoints: number; expiryDays: number };
  recentOrders: { orderNumber: string; status: string; paymentStatus: string; totalCents: number; createdAt: string }[];
}

function OverviewTab({ user, setTab, refreshUser }: { user: AuthUser; setTab: (t: string) => void; refreshUser: () => Promise<void> }) {
  const [note, setNote] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['account-overview'], queryFn: () => api<OverviewData>('/api/account/overview') });
  const { data: recs } = useQuery({ queryKey: ['account-recs'], queryFn: () => api<{ items: Recommendation[] }>('/api/account/recommendations') });

  async function resend() {
    try {
      const res = await api<{ message: string }>('/api/auth/resend-verification', { method: 'POST' });
      setNote(res.message);
      await refreshUser();
    } catch (err) {
      setNote(errorMessage(err));
    }
  }

  if (isLoading || !data) return <LoadingBlock />;

  return (
    <div className="space-y-6">
      {!user.emailVerified ? (
        <Alert tone="warning" title="Verify your email address">
          <p>We sent a verification link to {user.email}. Email delivery depends on the store's email provider. If you did not get it, you can request a new link.</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button size="sm" variant="outline" onClick={resend}>Resend verification email</Button>
            {note ? <span className="text-xs">{note}</span> : null}
          </div>
        </Alert>
      ) : null}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: 'Orders', value: data.stats.orders, tab: 'orders' },
          { label: 'Pet profiles', value: data.stats.pets, tab: 'pets' },
          { label: 'Wishlist items', value: data.stats.wishlist, tab: null },
          { label: 'Reward points', value: data.user.loyaltyPoints, tab: 'loyalty' },
        ].map((s) => (
          <button key={s.label} type="button" onClick={() => s.tab && setTab(s.tab)} className="card p-4 text-left transition-shadow hover:shadow-md">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="mt-1 font-heading text-2xl font-semibold text-forest">{s.value}</p>
          </button>
        ))}
      </div>

      <section className="card p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-semibold">Recent orders</h2>
          <button type="button" onClick={() => setTab('orders')} className="text-sm font-medium text-forest hover:underline">
            View all
          </button>
        </div>
        {data.recentOrders.length === 0 ? (
          <p className="mt-3 text-sm text-muted">You have no orders yet. <Link to="/shop" className="font-medium text-forest hover:underline">Start shopping</Link>.</p>
        ) : (
          <ul className="mt-4 divide-y divide-charcoal/8">
            {data.recentOrders.map((o) => (
              <li key={o.orderNumber} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <Link to={`/order/${o.orderNumber}`} className="font-medium text-forest hover:underline">
                    {o.orderNumber}
                  </Link>
                  <p className="text-xs text-muted">{formatDate(o.createdAt, true)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge className={STATUS_TONES[o.status]}>{ORDER_STATUS_LABELS[o.status] || o.status}</Badge>
                  <span className="font-semibold">{formatMoney(o.totalCents)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.loyalty.enabled ? (
        <section className="rounded-2xl bg-forest p-6 text-cream">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 font-heading text-lg font-semibold"><Award className="h-5 w-5 text-orange" aria-hidden="true" /> Paw Haven Rewards</p>
              <p className="mt-1 text-sm text-cream/80">
                Earn {data.loyalty.earnPointsPerDollar} point{data.loyalty.earnPointsPerDollar === 1 ? '' : 's'} per $1 on eligible paid purchases. {data.loyalty.redeemPointsPerDollar} points = $1 off at checkout (minimum {data.loyalty.minRedeemPoints} points). Points from refunded orders are reversed.
              </p>
            </div>
            <div className="text-right">
              <p className="font-heading text-3xl font-semibold text-orange">{data.user.loyaltyPoints}</p>
              <p className="text-xs text-cream/70">points available</p>
            </div>
          </div>
        </section>
      ) : null}

      {recs && recs.items.length > 0 ? (
        <section className="card p-6">
          <h2 className="font-heading text-lg font-semibold">Recommended for your pets</h2>
          <p className="mt-1 text-sm text-muted">Based on your pet profiles, past orders and viewed products. The reason is shown for each item.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {recs.items.slice(0, 4).map((r) => (
              <Link key={r.productId} to={`/product/${r.slug}`} className="flex gap-3 rounded-xl border border-charcoal/8 p-3 hover:border-forest/30">
                {r.image ? <img src={r.image} alt="" className="h-16 w-16 rounded-lg object-cover" /> : null}
                <div className="min-w-0">
                  <p className="line-clamp-1 text-sm font-medium">{r.name}</p>
                  <p className="text-sm font-semibold text-forest">{formatMoney(r.priceCents)}</p>
                  <p className="mt-1 text-xs text-muted">{r.reason}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- Orders
function OrdersTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['account-orders'],
    queryFn: () => api<{ orders: { orderNumber: string; status: string; paymentStatus: string; fulfillmentMethod: string | null; totalCents: number; itemCount: number; createdAt: string }[] }>('/api/account/orders'),
  });
  if (isLoading) return <LoadingBlock />;
  const orders = data?.orders ?? [];
  return (
    <section className="card p-6">
      <h2 className="font-heading text-lg font-semibold">Your orders</h2>
      {orders.length === 0 ? (
        <EmptyState icon={<Package className="h-7 w-7" />} title="No orders yet" description="When you place an order it will appear here with tracking updates." action={<Link to="/shop" className={buttonClass('primary', 'sm')}>Shop products</Link>} />
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr><th>Order</th><th>Date</th><th>Status</th><th>Payment</th><th>Items</th><th className="text-right">Total</th><th /></tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.orderNumber}>
                  <td className="font-medium">{o.orderNumber}</td>
                  <td className="whitespace-nowrap text-muted">{formatDate(o.createdAt)}</td>
                  <td><Badge className={STATUS_TONES[o.status]}>{ORDER_STATUS_LABELS[o.status] || o.status}</Badge></td>
                  <td><Badge className={STATUS_TONES[o.paymentStatus]}>{PAYMENT_STATUS_LABELS[o.paymentStatus] || o.paymentStatus}</Badge></td>
                  <td>{o.itemCount}</td>
                  <td className="text-right font-semibold">{formatMoney(o.totalCents)}</td>
                  <td className="text-right">
                    <Link to={`/order/${o.orderNumber}`} className="inline-flex items-center gap-1 text-sm font-medium text-forest hover:underline">
                      View <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Pets
interface Pet {
  id: number;
  name: string;
  species: string;
  speciesName: string;
  breed: string | null;
  birthDate: string | null;
  gender: string | null;
  photoUrl: string | null;
  foodPreferences: string | null;
  productPreferences: string | null;
}

const emptyPet = { name: '', species: 'dogs', breed: '', birthDate: '', gender: '', photoUrl: '', foodPreferences: '', productPreferences: '' };

function PetsTab() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyPet);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['pets'], queryFn: () => api<{ pets: Pet[] }>('/api/account/pets') });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        name: form.name,
        species: form.species,
        breed: form.breed || null,
        birthDate: form.birthDate || null,
        gender: form.gender || null,
        photoUrl: form.photoUrl || null,
        foodPreferences: form.foodPreferences || null,
        productPreferences: form.productPreferences || null,
      };
      if (editingId) await api(`/api/account/pets/${editingId}`, { method: 'PATCH', body });
      else await api('/api/account/pets', { method: 'POST', body });
    },
    onSuccess: async () => {
      setOpen(false);
      setMessage({ tone: 'success', text: editingId ? 'Pet profile updated.' : 'Pet profile created.' });
      await queryClient.invalidateQueries({ queryKey: ['pets'] });
      await queryClient.invalidateQueries({ queryKey: ['account-recs'] });
    },
    onError: (err) => setMessage({ tone: 'error', text: errorMessage(err) }),
  });

  async function remove(pet: Pet) {
    if (!window.confirm(`Delete ${pet.name}'s profile? This cannot be undone.`)) return;
    try {
      await api(`/api/account/pets/${pet.id}`, { method: 'DELETE' });
      setMessage({ tone: 'success', text: 'Pet profile deleted.' });
      await queryClient.invalidateQueries({ queryKey: ['pets'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  function startEdit(pet: Pet) {
    setEditingId(pet.id);
    setForm({
      name: pet.name,
      species: pet.species,
      breed: pet.breed || '',
      birthDate: pet.birthDate || '',
      gender: pet.gender || '',
      photoUrl: pet.photoUrl || '',
      foodPreferences: pet.foodPreferences || '',
      productPreferences: pet.productPreferences || '',
    });
    setOpen(true);
  }

  const pets = data?.pets ?? [];
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">Pet profiles</h2>
          <p className="text-sm text-muted">Pet profiles help us recommend suitable catalog products. They are not used for medical advice or diagnosis.</p>
        </div>
        <Button size="sm" onClick={() => { setEditingId(null); setForm(emptyPet); setOpen(true); }}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Add pet
        </Button>
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {isLoading ? (
        <LoadingBlock />
      ) : pets.length === 0 ? (
        <EmptyState icon={<PawPrint className="h-7 w-7" />} title="No pet profiles yet" description="Add your pets to get product recommendations matched to them." action={<Button size="sm" onClick={() => setOpen(true)}>Add your first pet</Button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {pets.map((pet) => (
            <article key={pet.id} className="card flex gap-4 p-4">
              {pet.photoUrl ? <img src={pet.photoUrl} alt={`Photo of ${pet.name}`} className="h-20 w-20 rounded-xl object-cover" /> : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-sage text-forest"><PawPrint className="h-8 w-8" aria-hidden="true" /></div>}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-heading font-semibold">{pet.name}</h3>
                    <p className="text-xs text-muted">
                      {pet.speciesName}{pet.breed ? ` · ${pet.breed}` : ''}{pet.birthDate ? ` · Born ${pet.birthDate}` : ''}{pet.gender ? ` · ${pet.gender}` : ''}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => startEdit(pet)} aria-label={`Edit ${pet.name}`} className="rounded-full p-1.5 text-muted hover:bg-sage hover:text-forest"><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                    <button type="button" onClick={() => remove(pet)} aria-label={`Delete ${pet.name}`} className="rounded-full p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                  </div>
                </div>
                {pet.foodPreferences ? <p className="mt-1.5 text-xs text-charcoal/75"><span className="font-medium">Food:</span> {pet.foodPreferences}</p> : null}
                {pet.productPreferences ? <p className="mt-0.5 text-xs text-charcoal/75"><span className="font-medium">Products:</span> {pet.productPreferences}</p> : null}
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editingId ? 'Edit pet profile' : 'Add pet profile'}>
        <form onSubmit={(e) => { e.preventDefault(); saveMutation.mutate(); }} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pet name" htmlFor="pet-name">
              <Input id="pet-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Pet category" htmlFor="pet-species">
              <Select id="pet-species" value={form.species} onChange={(e) => setForm({ ...form, species: e.target.value })}>
                {Object.entries(SPECIES_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Breed (optional)" htmlFor="pet-breed">
              <Input id="pet-breed" value={form.breed} onChange={(e) => setForm({ ...form, breed: e.target.value })} placeholder="e.g. Labrador Retriever" />
            </Field>
            <Field label="Date of birth (optional)" htmlFor="pet-birth">
              <Input id="pet-birth" type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
            </Field>
            <Field label="Gender (optional)" htmlFor="pet-gender">
              <Select id="pet-gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="">Prefer not to say</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="unknown">Unknown</option>
              </Select>
            </Field>
            <Field label="Photo URL (optional)" htmlFor="pet-photo" hint="An https:// link or a /images/... store image.">
              <Input id="pet-photo" value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} placeholder="https://..." />
            </Field>
          </div>
          <Field label="Food preferences (optional)" htmlFor="pet-food">
            <Input id="pet-food" value={form.foodPreferences} onChange={(e) => setForm({ ...form, foodPreferences: e.target.value })} placeholder="e.g. Chicken recipes, soft treats" />
          </Field>
          <Field label="Product preferences (optional)" htmlFor="pet-products">
            <Textarea id="pet-products" value={form.productPreferences} onChange={(e) => setForm({ ...form, productPreferences: e.target.value })} placeholder="e.g. Chew toys, plush beds" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saveMutation.isPending}>{editingId ? 'Save changes' : 'Create profile'}</Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

// ---------------------------------------------------------------- Subscriptions
interface Subscription {
  id: number;
  productId: number;
  name: string;
  slug: string;
  image: string | null;
  quantity: number;
  frequency: string;
  status: string;
  nextRenewalAt: string | null;
  priceCents: number;
  lastReminderAt?: string | null;
}

function SubscriptionsTab() {
  const queryClient = useQueryClient();
  const { refresh } = useCart();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['subscriptions'], queryFn: () => api<{ subscriptions: Subscription[]; renewalNote: string }>('/api/account/subscriptions') });

  async function update(id: number, body: Record<string, unknown>, okText: string) {
    setMessage(null);
    try {
      await api(`/api/account/subscriptions/${id}`, { method: 'PATCH', body });
      setMessage({ tone: 'success', text: okText });
      await queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  async function renew(sub: Subscription) {
    setMessage(null);
    try {
      const res = await api<{ message: string }>(`/api/account/subscriptions/${sub.id}/renew`, { method: 'POST' });
      await refresh();
      setMessage({ tone: 'success', text: res.message });
      await queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  if (isLoading) return <LoadingBlock />;
  const subs = data?.subscriptions ?? [];
  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-heading text-lg font-semibold">Recurring orders</h2>
        <p className="mt-1 text-sm text-muted">{data?.renewalNote || 'Renewals are reminder-based. No automatic charge is made without your payment authorization.'}</p>
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {subs.length === 0 ? (
        <EmptyState icon={<BellRing className="h-7 w-7" />} title="No recurring reminders yet" description="Open an eligible food or treat product page and select Create reminder." action={<Link to="/category/pet-food" className={buttonClass('primary', 'sm')}>Browse pet food</Link>} />
      ) : (
        <div className="space-y-4">
          {subs.map((s) => (
            <article key={s.id} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
              {s.image ? <Link to={`/product/${s.slug}`}><img src={s.image} alt="" className="h-20 w-20 rounded-xl object-cover" /></Link> : null}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/product/${s.slug}`} className="font-heading font-medium hover:text-forest">{s.name}</Link>
                  <Badge tone={s.status === 'active' ? 'sage' : s.status === 'paused' ? 'orange' : 'neutral'}>{s.status}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted">
                  Qty {s.quantity} · {s.frequency === 'biweekly' ? 'Every 2 weeks' : s.frequency === 'weekly' ? 'Every week' : 'Every month'} · {formatMoney(s.priceCents)} each
                </p>
                {s.status === 'active' && s.nextRenewalAt ? <p className="mt-1 text-xs text-forest">Next reminder: {formatDate(s.nextRenewalAt)}</p> : null}
                {s.status === 'paused' ? <p className="mt-1 text-xs text-muted">Paused. Resume to get the next reminder.</p> : null}
                {s.status === 'cancelled' ? <p className="mt-1 text-xs text-muted">Cancelled. You can create a new reminder from the product page.</p> : null}
              </div>
              {s.status !== 'cancelled' ? (
                <div className="flex flex-wrap gap-2">
                  {s.status === 'active' ? <Button size="sm" onClick={() => renew(s)}>Renew now</Button> : null}
                  {s.status === 'active' ? <Button size="sm" variant="outline" onClick={() => update(s.id, { action: 'pause' }, 'Recurring reminder paused.')}>Pause</Button> : null}
                  {s.status === 'paused' ? <Button size="sm" variant="outline" onClick={() => update(s.id, { action: 'resume' }, 'Recurring reminder resumed.')}>Resume</Button> : null}
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => { if (window.confirm('Cancel this recurring reminder?')) void update(s.id, { action: 'cancel' }, 'Recurring reminder cancelled.'); }}>Cancel</Button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Addresses
interface Address {
  id: number;
  label: string;
  full_name: string;
  phone: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  zip: string;
  is_default: number;
}
const emptyAddress = { label: 'Home', fullName: '', phone: '', line1: '', line2: '', city: '', state: 'CA', zip: '', isDefault: false };

function AddressesTab() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyAddress);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['addresses'], queryFn: () => api<{ addresses: Address[] }>('/api/account/addresses') });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      const body = { label: form.label, fullName: form.fullName, phone: form.phone || null, line1: form.line1, line2: form.line2 || null, city: form.city, state: form.state, zip: form.zip, isDefault: form.isDefault };
      if (editingId) await api(`/api/account/addresses/${editingId}`, { method: 'PATCH', body });
      else await api('/api/account/addresses', { method: 'POST', body });
      setOpen(false);
      setMessage({ tone: 'success', text: editingId ? 'Address updated.' : 'Address saved.' });
      await queryClient.invalidateQueries({ queryKey: ['addresses'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  async function remove(id: number) {
    if (!window.confirm('Delete this address?')) return;
    try {
      await api(`/api/account/addresses/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['addresses'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  const addresses = data?.addresses ?? [];
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">Saved addresses</h2>
          <p className="text-sm text-muted">Use a saved address to fill checkout faster.</p>
        </div>
        <Button size="sm" onClick={() => { setEditingId(null); setForm(emptyAddress); setOpen(true); }}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Add address
        </Button>
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {isLoading ? (
        <LoadingBlock />
      ) : addresses.length === 0 ? (
        <EmptyState icon={<MapPin className="h-7 w-7" />} title="No saved addresses" description="Add a shipping address for faster checkout." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {addresses.map((a) => (
            <article key={a.id} className="card p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-heading font-semibold">{a.label} {a.is_default ? <Badge tone="sage" className="ml-1">Default</Badge> : null}</p>
                  <p className="mt-1 text-sm text-charcoal/80">{a.full_name}</p>
                  <p className="text-sm text-muted">{a.line1}{a.line2 ? `, ${a.line2}` : ''}</p>
                  <p className="text-sm text-muted">{a.city}, {a.state} {a.zip}</p>
                  {a.phone ? <p className="text-sm text-muted">{a.phone}</p> : null}
                </div>
                <div className="flex gap-1">
                  <button type="button" aria-label={`Edit ${a.label} address`} onClick={() => { setEditingId(a.id); setForm({ label: a.label, fullName: a.full_name, phone: a.phone || '', line1: a.line1, line2: a.line2 || '', city: a.city, state: a.state, zip: a.zip, isDefault: !!a.is_default }); setOpen(true); }} className="rounded-full p-1.5 text-muted hover:bg-sage hover:text-forest"><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                  <button type="button" aria-label={`Delete ${a.label} address`} onClick={() => remove(a.id)} className="rounded-full p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editingId ? 'Edit address' : 'Add address'}>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Label" htmlFor="addr-label"><Input id="addr-label" required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Home, Work..." /></Field>
            <Field label="Full name" htmlFor="addr-name"><Input id="addr-name" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
            <Field label="Phone (optional)" htmlFor="addr-phone"><Input id="addr-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Street address" htmlFor="addr-line1"><Input id="addr-line1" required value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} /></Field>
            <Field label="Apartment, suite (optional)" htmlFor="addr-line2"><Input id="addr-line2" value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} /></Field>
            <Field label="City" htmlFor="addr-city"><Input id="addr-city" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
            <Field label="State" htmlFor="addr-state">
              <Select id="addr-state" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>
                {['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','DC'].map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="ZIP code" htmlFor="addr-zip"><Input id="addr-zip" required inputMode="numeric" placeholder="90001" value={form.zip} onChange={(e) => setForm({ ...form, zip: e.target.value })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} className="h-4 w-4 accent-forest" /> Use as my default address
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save address</Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

// ---------------------------------------------------------------- Loyalty
function LoyaltyTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['loyalty'],
    queryFn: () => api<{ points: number; terms: { enabled: boolean; earnPointsPerDollar: number; redeemPointsPerDollar: number; minRedeemPoints: number; expiryDays: number }; transactions: { id: number; points: number; type: string; note: string | null; orderNumber: string | null; createdAt: string }[] }>('/api/account/loyalty'),
  });
  if (isLoading || !data) return <LoadingBlock />;
  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-forest p-6 text-cream">
        <p className="flex items-center gap-2 font-heading text-lg font-semibold"><Award className="h-5 w-5 text-orange" aria-hidden="true" /> Reward points balance</p>
        <p className="mt-2 font-heading text-4xl font-semibold text-orange">{data.points}</p>
        <p className="mt-2 text-sm text-cream/80">
          {data.terms.enabled
            ? `Earn ${data.terms.earnPointsPerDollar} point${data.terms.earnPointsPerDollar === 1 ? '' : 's'} per $1 on eligible paid purchases (before tax and shipping). Redeem ${data.terms.redeemPointsPerDollar} points for $1 off at checkout, from ${data.terms.minRedeemPoints} points.`
            : 'Reward points are currently disabled by the store.'}
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-cream/75">
          <li>Points are a store benefit with no cash value and cannot be transferred.</li>
          <li>Points earned on a fully refunded order are reversed. Redeemed points are returned if an unpaid order is cancelled.</li>
          <li>Redemption happens at checkout and is shown on your order summary before you pay.</li>
        </ul>
      </div>
      <div className="card overflow-x-auto p-6">
        <h2 className="font-heading text-lg font-semibold">Points history</h2>
        {data.transactions.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No point transactions yet.</p>
        ) : (
          <table className="table-base mt-4">
            <thead><tr><th>Date</th><th>Type</th><th>Note</th><th className="text-right">Points</th></tr></thead>
            <tbody>
              {data.transactions.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap text-muted">{formatDate(t.createdAt)}</td>
                  <td className="capitalize">{t.type}</td>
                  <td>{t.note}{t.orderNumber ? ` (${t.orderNumber})` : ''}</td>
                  <td className={`text-right font-semibold ${t.points >= 0 ? 'text-forest' : 'text-red-600'}`}>{t.points >= 0 ? '+' : ''}{t.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Returns
function ReturnsTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['returns'],
    queryFn: () => api<{ returns: { id: number; orderNumber: string; reason: string; status: string; staffNote: string | null; createdAt: string }[] }>('/api/account/returns'),
  });
  if (isLoading) return <LoadingBlock />;
  const returns = data?.returns ?? [];
  return (
    <section className="card p-6">
      <h2 className="font-heading text-lg font-semibold">Return requests</h2>
      <p className="mt-1 text-sm text-muted">To start a return, open a delivered order and select “Request a return” (within 30 days of delivery). Read the <Link to="/returns" className="font-medium text-forest hover:underline">return policy</Link>.</p>
      {returns.length === 0 ? (
        <p className="mt-4 text-sm text-muted">You have no return requests.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Order</th><th>Requested</th><th>Reason</th><th>Status</th><th>Store note</th></tr></thead>
            <tbody>
              {returns.map((r) => (
                <tr key={r.id}>
                  <td><Link to={`/order/${r.orderNumber}`} className="font-medium text-forest hover:underline">{r.orderNumber}</Link></td>
                  <td className="whitespace-nowrap text-muted">{formatDate(r.createdAt)}</td>
                  <td className="max-w-xs">{r.reason}</td>
                  <td><Badge tone={r.status === 'denied' ? 'red' : r.status === 'refunded' ? 'forest' : 'sage'} className="capitalize">{r.status}</Badge></td>
                  <td className="max-w-xs text-muted">{r.staffNote || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Support
function SupportTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['account-tickets'],
    queryFn: () => api<{ tickets: { ticketNumber: string; type: string; subject: string; status: string; orderNumber: string | null; createdAt: string; updatedAt: string }[] }>('/api/account/tickets'),
  });
  if (isLoading) return <LoadingBlock />;
  const tickets = data?.tickets ?? [];
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">Support tickets</h2>
          <p className="text-sm text-muted">Questions about orders, products or returns. Replies are sent by email and stored here.</p>
        </div>
        <Link to="/contact" className={buttonClass('primary', 'sm')}>
          <Plus className="h-4 w-4" aria-hidden="true" /> New message
        </Link>
      </div>
      {tickets.length === 0 ? (
        <EmptyState icon={<MessageSquare className="h-7 w-7" />} title="No support tickets" description="Your messages and replies will appear here." />
      ) : (
        <div className="card overflow-x-auto p-6">
          <table className="table-base">
            <thead><tr><th>Ticket</th><th>Subject</th><th>Type</th><th>Status</th><th>Updated</th><th /></tr></thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.ticketNumber}>
                  <td className="font-medium">{t.ticketNumber}</td>
                  <td>{t.subject}</td>
                  <td className="capitalize text-muted">{t.type}</td>
                  <td><Badge className={STATUS_TONES[t.status]}>{t.status}</Badge></td>
                  <td className="whitespace-nowrap text-muted">{formatDate(t.updatedAt)}</td>
                  <td><Link to={`/support/${t.ticketNumber}`} className="text-sm font-medium text-forest hover:underline">Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Profile
function ProfileTab({ user, setUser, refreshUser }: { user: AuthUser; setUser: (u: AuthUser | null) => void; refreshUser: () => Promise<void> }) {
  const [form, setForm] = useState({ name: user.name, phone: user.phone || '' });
  const [prefs, setPrefs] = useState({ orderUpdates: user.notificationPrefs?.orderUpdates ?? true, promotions: user.notificationPrefs?.promotions ?? false, support: user.notificationPrefs?.support ?? true });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setForm({ name: user.name, phone: user.phone || '' });
    setPrefs({ orderUpdates: user.notificationPrefs?.orderUpdates ?? true, promotions: user.notificationPrefs?.promotions ?? false, support: user.notificationPrefs?.support ?? true });
  }, [user]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await api<{ user: AuthUser }>('/api/auth/me', { method: 'PATCH', body: { name: form.name, phone: form.phone, notificationPrefs: prefs } });
      setUser(res.user);
      setMessage({ tone: 'success', text: 'Profile updated.' });
      await refreshUser();
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-6">
      <h2 className="font-heading text-lg font-semibold">Profile &amp; notification preferences</h2>
      {message ? <Alert tone={message.tone} className="mt-3">{message.text}</Alert> : null}
      <form onSubmit={save} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="prof-name"><Input id="prof-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Phone" htmlFor="prof-phone"><Input id="prof-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        </div>
        <Field label="Email address" htmlFor="prof-email" hint="Contact the store if you need to change your account email.">
          <Input id="prof-email" value={user.email} disabled />
        </Field>
        <fieldset>
          <legend className="field-label">Email notifications</legend>
          <div className="space-y-2 text-sm">
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest" checked={prefs.orderUpdates} onChange={(e) => setPrefs({ ...prefs, orderUpdates: e.target.checked })} /><span>Order updates (payment, shipping and delivery notices)</span></label>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest" checked={prefs.support} onChange={(e) => setPrefs({ ...prefs, support: e.target.checked })} /><span>Support ticket replies</span></label>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest" checked={prefs.promotions} onChange={(e) => setPrefs({ ...prefs, promotions: e.target.checked })} /><span>Offers and promotions (optional)</span></label>
          </div>
        </fieldset>
        <Button type="submit" loading={busy}>Save profile</Button>
      </form>
      <div className="mt-6 border-t border-charcoal/8 pt-5 text-sm">
        <p className="flex items-center gap-2 font-medium"><ShieldAlert className="h-4 w-4 text-forest" aria-hidden="true" /> Password</p>
        <p className="mt-1 text-muted">You can change your password with a secure reset link.</p>
        <Link to="/forgot-password" className="mt-1.5 inline-block font-medium text-forest hover:underline">Send a password reset link</Link>
      </div>
      {user.emailVerified ? (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-forest"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Email address verified</p>
      ) : (
        <p className="mt-4 text-xs text-orange-dark">Email address not verified yet. Use “Resend verification email” on the Overview tab.</p>
      )}
    </section>
  );
}

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Pencil, Plus } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Field, Input, LoadingBlock, Modal, Pagination, Select, Textarea } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage } from '../../lib/api';
import { dollarsToCents, formatCentsInput, formatMoney } from '../../lib/format';
import { AdminPageTitle } from './AdminLayout';

interface AdminProduct {
  id: number;
  slug: string;
  name: string;
  sku: string;
  barcode: string | null;
  species: string;
  category: string;
  subcategory: string;
  brand: string | null;
  supplierId: number | null;
  description: string;
  images: string[];
  costCents: number;
  priceCents: number;
  discountPriceCents: number | null;
  lowStockThreshold: number;
  weightGrams: number | null;
  lengthMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  variations: { name: string; options: string[] }[];
  status: string;
  isFeatured: boolean;
  isSubscriptionEligible: boolean;
  quantity: number;
  reserved: number;
  available: number;
}

const SPECIES = ['dogs', 'cats', 'birds', 'fish', 'small-pets'];
const CATEGORIES = ['pet-food', 'toys-accessories', 'grooming-hygiene', 'health-wellness'];

const emptyForm = {
  name: '',
  slug: '',
  sku: '',
  barcode: '',
  species: 'dogs',
  category: 'pet-food',
  subcategory: 'dry-food',
  brand: '',
  supplierId: '',
  description: '',
  imagesText: '/images/dog.jpg',
  cost: '',
  price: '',
  discount: '',
  lowStockThreshold: '5',
  weightGrams: '',
  lengthMm: '',
  widthMm: '',
  heightMm: '',
  status: 'active',
  isFeatured: false,
  isSubscriptionEligible: false,
  initialStock: '0',
};

export default function AdminProducts() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'admin' || user?.role === 'manager';
  const [filters, setFilters] = useState({ q: '', status: 'all', page: 1 });
  const [applied, setApplied] = useState(filters);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-products', applied],
    queryFn: () => api<{ items: AdminProduct[]; total: number; page: number; totalPages: number }>(`/api/admin/products?q=${encodeURIComponent(applied.q)}&status=${applied.status}&page=${applied.page}&pageSize=20`),
  });
  const { data: supplierData } = useQuery({ queryKey: ['admin-suppliers'], queryFn: () => api<{ suppliers: { id: number; name: string }[] }>('/api/admin/suppliers') });

  function startCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage(null);
    setOpen(true);
  }

  function startEdit(p: AdminProduct) {
    setEditing(p);
    setForm({
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      barcode: p.barcode || '',
      species: p.species,
      category: p.category,
      subcategory: p.subcategory,
      brand: p.brand || '',
      supplierId: p.supplierId ? String(p.supplierId) : '',
      description: p.description,
      imagesText: p.images.join('\n'),
      cost: formatCentsInput(p.costCents),
      price: formatCentsInput(p.priceCents),
      discount: p.discountPriceCents === null ? '' : formatCentsInput(p.discountPriceCents),
      lowStockThreshold: String(p.lowStockThreshold),
      weightGrams: p.weightGrams ? String(p.weightGrams) : '',
      lengthMm: p.lengthMm ? String(p.lengthMm) : '',
      widthMm: p.widthMm ? String(p.widthMm) : '',
      heightMm: p.heightMm ? String(p.heightMm) : '',
      status: p.status,
      isFeatured: p.isFeatured,
      isSubscriptionEligible: p.isSubscriptionEligible,
      initialStock: '0',
    });
    setMessage(null);
    setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      const images = form.imagesText.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
      const body: Record<string, unknown> = {
        name: form.name,
        slug: form.slug || undefined,
        sku: form.sku,
        barcode: form.barcode || null,
        species: form.species,
        category: form.category,
        subcategory: form.subcategory,
        brand: form.brand || null,
        supplierId: form.supplierId ? Number(form.supplierId) : null,
        description: form.description,
        images,
        costCents: dollarsToCents(form.cost),
        priceCents: dollarsToCents(form.price),
        discountPriceCents: form.discount ? dollarsToCents(form.discount) : null,
        lowStockThreshold: Number(form.lowStockThreshold) || 0,
        weightGrams: form.weightGrams ? Number(form.weightGrams) : null,
        lengthMm: form.lengthMm ? Number(form.lengthMm) : null,
        widthMm: form.widthMm ? Number(form.widthMm) : null,
        heightMm: form.heightMm ? Number(form.heightMm) : null,
        status: form.status,
        isFeatured: form.isFeatured,
        isSubscriptionEligible: form.isSubscriptionEligible,
      };
      if (editing) {
        await api(`/api/admin/products/${editing.id}`, { method: 'PATCH', body });
        setMessage({ tone: 'success', text: `Product "${form.name}" updated.` });
      } else {
        body.initialStock = Number(form.initialStock) || 0;
        await api('/api/admin/products', { method: 'POST', body });
        setMessage({ tone: 'success', text: `Product "${form.name}" created. Stock is recorded as an opening stock movement.` });
      }
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      await refetch();
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function archive(p: AdminProduct) {
    if (!window.confirm(`Archive "${p.name}"? It will be hidden from the shop. Past orders and stock history are kept.`)) return;
    try {
      await api(`/api/admin/products/${p.id}`, { method: 'DELETE' });
      setMessage({ tone: 'success', text: `"${p.name}" archived.` });
      await refetch();
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  const items = data?.items ?? [];

  return (
    <>
      <AdminPageTitle
        title="Products"
        description="Create and edit the shared catalog. The same product records are used across the online shop. Stock changes happen through inventory movements, never by typing over a number."
        action={canEdit ? <Button size="sm" onClick={startCreate}><Plus className="h-4 w-4" aria-hidden="true" /> New product</Button> : <Badge>View only for your role</Badge>}
      />

      {message && !open ? <Alert tone={message.tone} className="mb-4">{message.text}</Alert> : null}

      <form
        className="card mb-4 flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied({ ...filters, page: 1 });
        }}
      >
        <Field label="Search" htmlFor="ap-q" className="min-w-56 flex-1"><Input id="ap-q" placeholder="Name, SKU, brand or barcode" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} /></Field>
        <Field label="Status" htmlFor="ap-status">
          <Select id="ap-status" value={filters.status} onChange={(e) => { setFilters({ ...filters, status: e.target.value }); setApplied({ ...filters, status: e.target.value, page: 1 }); }}>
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </Select>
        </Field>
        <Button type="submit" size="sm" variant="outline">Search</Button>
      </form>

      {isLoading ? (
        <LoadingBlock />
      ) : items.length === 0 ? (
        <EmptyState title="No products found" description="Change the filters or create a product." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th className="text-right">Actions</th></tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      {p.images[0] ? <img src={p.images[0]} alt="" className="h-11 w-11 rounded-lg object-cover" loading="lazy" /> : null}
                      <div>
                        <p className="font-medium text-charcoal">{p.name}</p>
                        <p className="text-xs text-muted">{p.sku} · {p.brand || 'No brand'}{p.isFeatured ? ' · Featured' : ''}</p>
                      </div>
                    </div>
                  </td>
                  <td className="text-xs capitalize text-muted">{p.species.replace('-', ' ')}<br />{p.category.replace('-', ' ')}</td>
                  <td>
                    <span className="font-semibold text-forest">{formatMoney(p.discountPriceCents ?? p.priceCents)}</span>
                    {p.discountPriceCents !== null ? <span className="block text-xs text-muted line-through">{formatMoney(p.priceCents)}</span> : null}
                    <span className="block text-[11px] text-muted">Cost {formatMoney(p.costCents)}</span>
                  </td>
                  <td>
                    <span className={p.available <= 0 ? 'font-medium text-red-600' : p.available <= p.lowStockThreshold ? 'font-medium text-orange-dark' : 'font-medium'}>{p.available} available</span>
                    <span className="block text-xs text-muted">{p.quantity} on hand · {p.reserved} reserved</span>
                  </td>
                  <td><Badge tone={p.status === 'active' ? 'sage' : p.status === 'draft' ? 'orange' : 'neutral'}>{p.status}</Badge></td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      {canEdit ? <Button size="sm" variant="ghost" onClick={() => startEdit(p)} aria-label={`Edit ${p.name}`}><Pencil className="h-4 w-4" aria-hidden="true" /></Button> : null}
                      {user?.role === 'admin' && p.status !== 'archived' ? <Button size="sm" variant="ghost" className="text-red-600" onClick={() => archive(p)} aria-label={`Archive ${p.name}`}><Archive className="h-4 w-4" aria-hidden="true" /></Button> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data ? <Pagination page={data.page} totalPages={data.totalPages} onChange={(page) => { const next = { ...applied, page }; setApplied(next); setFilters(next); }} /> : null}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit ${editing.name}` : 'New product'} wide>
        <form onSubmit={save} className="space-y-5">
          {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Product name" htmlFor="pf-name" className="sm:col-span-2"><Input id="pf-name" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="URL slug (optional)" htmlFor="pf-slug" hint="Generated from the name when empty."><Input id="pf-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="auto" /></Field>
            <Field label="SKU" htmlFor="pf-sku"><Input id="pf-sku" required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></Field>
            <Field label="Barcode (optional)" htmlFor="pf-barcode"><Input id="pf-barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} /></Field>
            <Field label="Brand (optional)" htmlFor="pf-brand"><Input id="pf-brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></Field>
            <Field label="Pet category" htmlFor="pf-species">
              <Select id="pf-species" value={form.species} onChange={(e) => setForm({ ...form, species: e.target.value })}>
                {SPECIES.map((s) => <option key={s} value={s}>{s.replace('-', ' ')}</option>)}
              </Select>
            </Field>
            <Field label="Product category" htmlFor="pf-category">
              <Select id="pf-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace('-', ' ')}</option>)}
              </Select>
            </Field>
            <Field label="Subcategory" htmlFor="pf-subcategory" hint="e.g. dry-food, toys, beds, filters"><Input id="pf-subcategory" required value={form.subcategory} onChange={(e) => setForm({ ...form, subcategory: e.target.value })} /></Field>
            <Field label="Supplier (optional)" htmlFor="pf-supplier">
              <Select id="pf-supplier" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
                <option value="">No supplier</option>
                {(supplierData?.suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="Status" htmlFor="pf-status">
              <Select id="pf-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">Active (visible in shop)</option>
                <option value="draft">Draft (hidden)</option>
                <option value="archived">Archived</option>
              </Select>
            </Field>
          </div>
          <Field label="Description" htmlFor="pf-desc"><Textarea id="pf-desc" required minLength={10} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Image URLs (one per line)" htmlFor="pf-images" hint="Use https:// links or /images/... store images. The first image is the main photo.">
            <Textarea id="pf-images" rows={2} value={form.imagesText} onChange={(e) => setForm({ ...form, imagesText: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <Field label="Purchase cost ($)" htmlFor="pf-cost"><Input id="pf-cost" type="number" min="0" step="0.01" required value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} /></Field>
            <Field label="Selling price ($)" htmlFor="pf-price"><Input id="pf-price" type="number" min="0" step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
            <Field label="Discount price ($, optional)" htmlFor="pf-discount"><Input id="pf-discount" type="number" min="0" step="0.01" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} /></Field>
            <Field label="Low stock threshold" htmlFor="pf-low"><Input id="pf-low" type="number" min="0" step="1" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} /></Field>
            <Field label="Weight (g, optional)" htmlFor="pf-weight"><Input id="pf-weight" type="number" min="0" value={form.weightGrams} onChange={(e) => setForm({ ...form, weightGrams: e.target.value })} /></Field>
            <Field label="Length (mm)" htmlFor="pf-l"><Input id="pf-l" type="number" min="0" value={form.lengthMm} onChange={(e) => setForm({ ...form, lengthMm: e.target.value })} /></Field>
            <Field label="Width (mm)" htmlFor="pf-w"><Input id="pf-w" type="number" min="0" value={form.widthMm} onChange={(e) => setForm({ ...form, widthMm: e.target.value })} /></Field>
            <Field label="Height (mm)" htmlFor="pf-h"><Input id="pf-h" type="number" min="0" value={form.heightMm} onChange={(e) => setForm({ ...form, heightMm: e.target.value })} /></Field>
            {!editing ? <Field label="Opening stock" htmlFor="pf-stock" hint="Recorded as an opening stock movement."><Input id="pf-stock" type="number" min="0" step="1" value={form.initialStock} onChange={(e) => setForm({ ...form, initialStock: e.target.value })} /></Field> : null}
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-forest" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} /> Featured product</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-forest" checked={form.isSubscriptionEligible} onChange={(e) => setForm({ ...form, isSubscriptionEligible: e.target.checked })} /> Eligible for recurring reminders</label>
          </div>
          {editing ? <p className="rounded-xl bg-sage/60 p-3 text-xs text-charcoal/75">Stock for existing products is changed on the Inventory page so every change is recorded with a reason and an employee name.</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>{editing ? 'Save changes' : 'Create product'}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

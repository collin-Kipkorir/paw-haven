import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Field, Input, LoadingBlock, Modal, Select } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage } from '../../lib/api';
import { dollarsToCents, formatCentsInput, formatDate, formatMoney } from '../../lib/format';
import { AdminPageTitle } from './AdminLayout';

interface Promotion {
  id: number;
  code: string | null;
  name: string;
  type: 'percentage' | 'fixed' | 'free_shipping';
  value: number;
  scope: 'all' | 'category' | 'species' | 'product';
  scopeValue: string | null;
  minSubtotalCents: number;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  usageLimit: number | null;
  usedCount: number;
}

const emptyForm = { name: '', code: '', type: 'percentage', value: '', scope: 'all', scopeValue: '', minSubtotal: '', startsAt: '', endsAt: '', active: true, usageLimit: '' };

function valueLabel(p: Promotion): string {
  if (p.type === 'percentage') return `${(p.value / 100).toFixed(2).replace(/\.00$/, '')}% off`;
  if (p.type === 'fixed') return `${formatMoney(p.value)} off`;
  return 'Free shipping';
}

export default function AdminPromotions() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'admin' || user?.role === 'manager';
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ['admin-promotions'], queryFn: () => api<{ promotions: Promotion[] }>('/api/admin/promotions') });
  const { data: productData } = useQuery({ queryKey: ['admin-products-all'], queryFn: () => api<{ items: { id: number; name: string }[] }>('/api/admin/products?pageSize=100&status=active') });

  function startCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage(null);
    setOpen(true);
  }

  function startEdit(p: Promotion) {
    setEditing(p);
    setForm({
      name: p.name,
      code: p.code || '',
      type: p.type,
      value: p.type === 'percentage' ? String(p.value / 100) : p.type === 'fixed' ? formatCentsInput(p.value) : '',
      scope: p.scope,
      scopeValue: p.scopeValue || '',
      minSubtotal: p.minSubtotalCents ? formatCentsInput(p.minSubtotalCents) : '',
      startsAt: p.startsAt ? p.startsAt.slice(0, 16) : '',
      endsAt: p.endsAt ? p.endsAt.slice(0, 16) : '',
      active: p.active,
      usageLimit: p.usageLimit ? String(p.usageLimit) : '',
    });
    setMessage(null);
    setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const type = form.type as Promotion['type'];
      const body: Record<string, unknown> = {
        name: form.name,
        code: form.code.trim() || null,
        type,
        value: type === 'percentage' ? Math.round(Number(form.value) * 100) : type === 'fixed' ? dollarsToCents(form.value) : 0,
        scope: form.scope,
        scopeValue: form.scope === 'all' ? null : form.scopeValue,
        minSubtotalCents: form.minSubtotal ? dollarsToCents(form.minSubtotal) : 0,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
        active: form.active,
        usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
      };
      if (editing) {
        await api(`/api/admin/promotions/${editing.id}`, { method: 'PATCH', body });
        setMessage({ tone: 'success', text: `Promotion "${form.name}" updated.` });
      } else {
        await api('/api/admin/promotions', { method: 'POST', body });
        setMessage({ tone: 'success', text: `Promotion "${form.name}" created.` });
      }
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-promotions'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(p: Promotion) {
    try {
      await api(`/api/admin/promotions/${p.id}`, { method: 'PATCH', body: { active: !p.active } });
      await queryClient.invalidateQueries({ queryKey: ['admin-promotions'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  const promotions = data?.promotions ?? [];

  return (
    <>
      <AdminPageTitle
        title="Promotions & Campaigns"
        description="Discount codes and automatic promotions. Leave the code empty for an automatic promotion that applies to matching items. Percentage values are stored in basis points (1000 = 10%)."
        action={canEdit ? <Button size="sm" onClick={startCreate}><Plus className="h-4 w-4" aria-hidden="true" /> New promotion</Button> : <Badge>View only for your role</Badge>}
      />
      {message && !open ? <Alert tone={message.tone} className="mb-4">{message.text}</Alert> : null}

      {isLoading ? (
        <LoadingBlock />
      ) : promotions.length === 0 ? (
        <EmptyState title="No promotions yet" description="Create a discount code or an automatic promotion." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Promotion</th><th>Discount</th><th>Applies to</th><th>Window</th><th>Usage</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {promotions.map((p) => (
                <tr key={p.id}>
                  <td><p className="font-medium">{p.name}</p><p className="text-xs text-muted">{p.code ? <Badge tone="sage">{p.code}</Badge> : 'Automatic (no code)'}</p></td>
                  <td>{valueLabel(p)}{p.minSubtotalCents > 0 ? <p className="text-xs text-muted">Min order {formatMoney(p.minSubtotalCents)}</p> : null}</td>
                  <td className="text-xs capitalize">{p.scope === 'all' ? 'Whole catalog' : `${p.scope}: ${p.scope === 'product' ? productData?.items.find((x) => String(x.id) === p.scopeValue)?.name || p.scopeValue : p.scopeValue}`}</td>
                  <td className="text-xs text-muted">{p.startsAt ? formatDate(p.startsAt) : 'Now'}<br />to {p.endsAt ? formatDate(p.endsAt) : 'No end date'}</td>
                  <td className="text-xs">{p.usedCount}{p.usageLimit ? ` / ${p.usageLimit}` : ''}</td>
                  <td><Badge tone={p.active ? 'sage' : 'neutral'}>{p.active ? 'Active' : 'Inactive'}</Badge></td>
                  <td className="text-right">
                    {canEdit ? (
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => startEdit(p)}><Pencil className="h-4 w-4" aria-hidden="true" /></Button>
                        <Button size="sm" variant="ghost" onClick={() => void toggleActive(p)}>{p.active ? 'Deactivate' : 'Activate'}</Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit ${editing.name}` : 'New promotion'} wide>
        <form onSubmit={save} className="space-y-4">
          {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Promotion name" htmlFor="pr-name"><Input id="pr-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Discount code (optional)" htmlFor="pr-code" hint="Leave empty to run it automatically for matching items."><Input id="pr-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. WELCOME10" /></Field>
            <Field label="Discount type" htmlFor="pr-type">
              <Select id="pr-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="percentage">Percentage off</option>
                <option value="fixed">Fixed amount off</option>
                <option value="free_shipping">Free shipping</option>
              </Select>
            </Field>
            {form.type !== 'free_shipping' ? (
              <Field label={form.type === 'percentage' ? 'Percent off (e.g. 10)' : 'Amount off ($)'} htmlFor="pr-value"><Input id="pr-value" type="number" min="0.01" step="0.01" required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></Field>
            ) : null}
            <Field label="Applies to" htmlFor="pr-scope">
              <Select id="pr-scope" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value, scopeValue: '' })}>
                <option value="all">Whole catalog</option>
                <option value="category">One product category</option>
                <option value="species">One pet category</option>
                <option value="product">One product</option>
              </Select>
            </Field>
            {form.scope !== 'all' ? (
              <Field label="Target" htmlFor="pr-scope-value">
                <Select id="pr-scope-value" required value={form.scopeValue} onChange={(e) => setForm({ ...form, scopeValue: e.target.value })}>
                  <option value="">Select...</option>
                  {form.scope === 'category' ? ['pet-food', 'toys-accessories', 'grooming-hygiene', 'health-wellness'].map((c) => <option key={c} value={c}>{c.replace('-', ' ')}</option>) : null}
                  {form.scope === 'species' ? ['dogs', 'cats', 'birds', 'fish', 'small-pets'].map((c) => <option key={c} value={c}>{c.replace('-', ' ')}</option>) : null}
                  {form.scope === 'product' ? (productData?.items || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>) : null}
                </Select>
              </Field>
            ) : null}
            <Field label="Minimum order after other discounts ($, optional)" htmlFor="pr-min"><Input id="pr-min" type="number" min="0" step="0.01" value={form.minSubtotal} onChange={(e) => setForm({ ...form, minSubtotal: e.target.value })} /></Field>
            <Field label="Usage limit (optional)" htmlFor="pr-limit" hint="Total number of times the code can be used."><Input id="pr-limit" type="number" min="1" step="1" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} /></Field>
            <Field label="Starts (optional)" htmlFor="pr-start"><Input id="pr-start" type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></Field>
            <Field label="Ends (optional)" htmlFor="pr-end"><Input id="pr-end" type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-forest" /> Active (customers can use it inside the date window)</label>
          <p className="rounded-xl bg-sage/60 p-3 text-xs text-charcoal/75">Only one discount code can be used per order. Automatic promotions and one code can combine. Free-shipping codes make shipping free but do not reduce item prices.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>{editing ? 'Save promotion' : 'Create promotion'}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

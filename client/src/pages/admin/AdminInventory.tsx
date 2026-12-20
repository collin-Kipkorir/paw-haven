import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownUp, Building2, ClipboardList, PackagePlus, Pencil, Plus, Trash2, Truck } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Field, Input, LoadingBlock, Modal, Select, Textarea, cn } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage } from '../../lib/api';
import { dollarsToCents, formatDate, formatMoney } from '../../lib/format';
import { AdminPageTitle } from './AdminLayout';

type Tab = 'stock' | 'suppliers' | 'purchasing';

interface InvRow {
  productId: number;
  name: string;
  sku: string;
  species: string;
  costCents: number;
  priceCents: number;
  quantity: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  costValueCents: number;
  retailValueCents: number;
}
interface Movement {
  id: number;
  product_name: string;
  sku: string;
  type: string;
  quantity_delta: number;
  prev_qty: number;
  new_qty: number;
  reason: string | null;
  reference_type: string | null;
  reference_id: string | null;
  created_at: string;
  user_name: string | null;
  branch_name: string;
}
interface Supplier {
  id: number;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  paymentTerms: string | null;
  notes: string | null;
  productCount?: number;
}
interface PurchaseOrder {
  id: number;
  poNumber: string;
  supplierId: number;
  supplierName: string;
  status: string;
  notes: string | null;
  expectedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  totalCostCents: number;
  items: { id: number; productId: number; productName: string; sku: string; quantityOrdered: number; quantityReceived: number; unitCostCents: number }[];
}

const emptySupplier = { name: '', contactPerson: '', email: '', phone: '', address: '', paymentTerms: '', notes: '' };

export default function AdminInventory() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isManager = user?.role === 'admin' || user?.role === 'manager';
  const [tab, setTab] = useState<Tab>('stock');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const { data: inv, isLoading: invLoading } = useQuery({
    queryKey: ['admin-inventory'],
    queryFn: () => api<{ rows: InvRow[]; totals: { totalUnits: number; costValueCents: number; retailValueCents: number }; movements: Movement[] }>('/api/admin/inventory?limit=60'),
  });
  const { data: supData } = useQuery({ queryKey: ['admin-suppliers'], queryFn: () => api<{ suppliers: Supplier[] }>('/api/admin/suppliers') });
  const { data: poData } = useQuery({ queryKey: ['admin-pos'], queryFn: () => api<{ purchaseOrders: PurchaseOrder[] }>('/api/admin/purchase-orders') });

  // ---------------- stock adjustment
  const [adj, setAdj] = useState({ productId: '', mode: 'delta', amount: '', reason: '' });
  const [adjBusy, setAdjBusy] = useState(false);

  async function submitAdjust(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setAdjBusy(true);
    try {
      const amount = Number(adj.amount);
      if (!Number.isInteger(amount)) throw new Error('Enter a whole number.');
      const body = adj.mode === 'delta' ? { productId: Number(adj.productId), delta: amount, reason: adj.reason } : { productId: Number(adj.productId), newQuantity: amount, reason: adj.reason };
      const res = await api<{ prevQty: number; newQty: number }>('/api/admin/inventory/adjust', { method: 'POST', body });
      setMessage({ tone: 'success', text: `Stock updated from ${res.prevQty} to ${res.newQty}. The adjustment is recorded in the movement history.` });
      setAdj({ productId: adj.productId, mode: adj.mode, amount: '', reason: '' });
      await queryClient.invalidateQueries({ queryKey: ['admin-inventory'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setAdjBusy(false);
    }
  }

  // ---------------- suppliers
  const [supOpen, setSupOpen] = useState(false);
  const [supEdit, setSupEdit] = useState<Supplier | null>(null);
  const [supForm, setSupForm] = useState(emptySupplier);
  const [supBusy, setSupBusy] = useState(false);

  async function saveSupplier(e: React.FormEvent) {
    e.preventDefault();
    setSupBusy(true);
    setMessage(null);
    try {
      if (supEdit) await api(`/api/admin/suppliers/${supEdit.id}`, { method: 'PATCH', body: supForm });
      else await api('/api/admin/suppliers', { method: 'POST', body: supForm });
      setSupOpen(false);
      setMessage({ tone: 'success', text: supEdit ? 'Supplier updated.' : 'Supplier created.' });
      await queryClient.invalidateQueries({ queryKey: ['admin-suppliers'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setSupBusy(false);
    }
  }

  async function deleteSupplier(s: Supplier) {
    if (!window.confirm(`Delete supplier "${s.name}"?`)) return;
    try {
      await api(`/api/admin/suppliers/${s.id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['admin-suppliers'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  // ---------------- purchase orders
  const [poOpen, setPoOpen] = useState(false);
  const [poForm, setPoForm] = useState<{ supplierId: string; expectedAt: string; notes: string; items: { productId: string; quantity: string; unitCost: string }[] }>({ supplierId: '', expectedAt: '', notes: '', items: [{ productId: '', quantity: '1', unitCost: '' }] });
  const [poBusy, setPoBusy] = useState(false);
  const [poDetail, setPoDetail] = useState<PurchaseOrder | null>(null);
  const [receiveForm, setReceiveForm] = useState<Record<number, string>>({});
  const [receiveNote, setReceiveNote] = useState('');

  async function openPoDetail(id: number) {
    setMessage(null);
    try {
      const res = await api<{ purchaseOrder: PurchaseOrder }>(`/api/admin/purchase-orders/${id}`);
      setPoDetail(res.purchaseOrder);
      const form: Record<number, string> = {};
      for (const item of res.purchaseOrder.items) form[item.id] = String(item.quantityOrdered - item.quantityReceived);
      setReceiveForm(form);
      setReceiveNote('');
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  async function createPo(e: React.FormEvent) {
    e.preventDefault();
    setPoBusy(true);
    setMessage(null);
    try {
      const body = {
        supplierId: Number(poForm.supplierId),
        expectedAt: poForm.expectedAt || null,
        notes: poForm.notes || null,
        items: poForm.items.map((i) => ({ productId: Number(i.productId), quantity: Number(i.quantity), unitCostCents: dollarsToCents(i.unitCost) })),
      };
      const res = await api<{ purchaseOrder: PurchaseOrder }>('/api/admin/purchase-orders', { method: 'POST', body });
      setPoOpen(false);
      setMessage({ tone: 'success', text: `Purchase order ${res.purchaseOrder.poNumber} created. Stock changes only when you confirm receiving.` });
      setPoForm({ supplierId: '', expectedAt: '', notes: '', items: [{ productId: '', quantity: '1', unitCost: '' }] });
      await queryClient.invalidateQueries({ queryKey: ['admin-pos'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setPoBusy(false);
    }
  }

  async function receivePo(e: React.FormEvent) {
    e.preventDefault();
    if (!poDetail) return;
    setPoBusy(true);
    setMessage(null);
    try {
      const items = poDetail.items.map((i) => ({ itemId: i.id, quantityReceived: Number(receiveForm[i.id]) || 0 }));
      const res = await api<{ purchaseOrder: PurchaseOrder }>(`/api/admin/purchase-orders/${poDetail.id}/receive`, { method: 'POST', body: { items, note: receiveNote || null } });
      setMessage({ tone: 'success', text: `Receiving recorded for ${res.purchaseOrder.poNumber}. Stock was increased and the movement history was updated.` });
      await queryClient.invalidateQueries({ queryKey: ['admin-pos'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-inventory'] });
      await openPoDetail(poDetail.id);
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setPoBusy(false);
    }
  }

  async function cancelPo(po: PurchaseOrder) {
    if (!window.confirm(`Cancel purchase order ${po.poNumber}?`)) return;
    try {
      await api(`/api/admin/purchase-orders/${po.id}/cancel`, { method: 'POST' });
      setMessage({ tone: 'success', text: `${po.poNumber} cancelled.` });
      await queryClient.invalidateQueries({ queryKey: ['admin-pos'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  const rows = inv?.rows ?? [];

  return (
    <>
      <AdminPageTitle title="Inventory & Purchasing" description="Online stock for the fulfilment location. Receiving, adjustments, transfers, reservations and paid sales all create movement records." />

      <div className="mb-4 flex flex-wrap gap-2">
        {([['stock', 'Stock & movements', ArrowDownUp], ['suppliers', 'Suppliers', Building2], ['purchasing', 'Purchase orders', ClipboardList]] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={cn('inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium', tab === key ? 'bg-forest text-white' : 'bg-white text-charcoal/80 hover:bg-sage')}>
            <Icon className="h-4 w-4" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      {message ? <Alert tone={message.tone} className="mb-4">{message.text}</Alert> : null}

      {tab === 'stock' ? (
        invLoading || !inv ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="card p-4"><p className="text-xs text-muted">Units on hand</p><p className="mt-1 font-heading text-2xl font-semibold">{inv.totals.totalUnits}</p></div>
              <div className="card p-4"><p className="text-xs text-muted">Inventory value at cost</p><p className="mt-1 font-heading text-2xl font-semibold text-forest">{formatMoney(inv.totals.costValueCents)}</p></div>
              <div className="card p-4"><p className="text-xs text-muted">Retail value at current prices</p><p className="mt-1 font-heading text-2xl font-semibold">{formatMoney(inv.totals.retailValueCents)}</p></div>
            </div>

            {isManager ? (
              <form onSubmit={submitAdjust} className="card p-5">
                <h3 className="flex items-center gap-2 font-heading text-base font-semibold"><PackagePlus className="h-4 w-4 text-forest" aria-hidden="true" /> Stock adjustment</h3>
                <p className="mt-1 text-xs text-muted">Every adjustment needs a reason. For new stock from a supplier, use Purchase orders → Receive instead.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Product" htmlFor="adj-product" className="lg:col-span-2">
                    <Select id="adj-product" required value={adj.productId} onChange={(e) => setAdj({ ...adj, productId: e.target.value })}>
                      <option value="">Select a product...</option>
                      {rows.map((r) => <option key={r.productId} value={r.productId}>{r.name} ({r.sku}) — {r.quantity} on hand</option>)}
                    </Select>
                  </Field>
                  <Field label="Change type" htmlFor="adj-mode">
                    <Select id="adj-mode" value={adj.mode} onChange={(e) => setAdj({ ...adj, mode: e.target.value })}>
                      <option value="delta">Add or remove units (+/−)</option>
                      <option value="new">Set new quantity</option>
                    </Select>
                  </Field>
                  <Field label={adj.mode === 'delta' ? 'Units (use minus to reduce)' : 'New quantity'} htmlFor="adj-amount">
                    <Input id="adj-amount" type="number" step="1" required value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} />
                  </Field>
                  <Field label="Reason" htmlFor="adj-reason" className="sm:col-span-2 lg:col-span-3">
                    <Input id="adj-reason" required minLength={3} placeholder="e.g. Damaged in transit, cycle count, return to supplier" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} />
                  </Field>
                  <div className="flex items-end"><Button type="submit" loading={adjBusy} className="w-full">Record adjustment</Button></div>
                </div>
              </form>
            ) : (
              <Alert tone="info">Stock adjustments and purchase orders need a manager or administrator. Your role can view stock and movements.</Alert>
            )}

            <section className="card overflow-x-auto">
              <div className="border-b border-charcoal/8 px-5 py-4"><h3 className="font-heading text-base font-semibold">Stock by product</h3></div>
              <table className="table-base">
                <thead><tr><th>Product</th><th className="text-right">On hand</th><th className="text-right">Reserved</th><th className="text-right">Available</th><th className="text-right">Threshold</th><th className="text-right">Cost value</th><th className="text-right">Retail value</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.productId}>
                      <td><p className="font-medium">{r.name}</p><p className="text-xs text-muted">{r.sku}</p></td>
                      <td className="text-right">{r.quantity}</td>
                      <td className="text-right">{r.reserved}</td>
                      <td className={cn('text-right font-semibold', r.available <= 0 ? 'text-red-600' : r.available <= r.lowStockThreshold ? 'text-orange-dark' : 'text-forest')}>{r.available}</td>
                      <td className="text-right text-muted">{r.lowStockThreshold}</td>
                      <td className="text-right">{formatMoney(r.costValueCents)}</td>
                      <td className="text-right">{formatMoney(r.retailValueCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="card overflow-x-auto">
              <div className="border-b border-charcoal/8 px-5 py-4"><h3 className="font-heading text-base font-semibold">Recent inventory movements</h3></div>
              {inv.movements.length === 0 ? (
                <p className="p-5 text-sm text-muted">No stock movements yet.</p>
              ) : (
                <table className="table-base">
                  <thead><tr><th>Date</th><th>Product</th><th>Type</th><th className="text-right">Change</th><th className="text-right">Before → after</th><th>Reason / reference</th><th>By</th></tr></thead>
                  <tbody>
                    {inv.movements.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap text-muted">{formatDate(m.created_at, true)}</td>
                        <td><p className="font-medium">{m.product_name}</p><p className="text-xs text-muted">{m.sku}</p></td>
                        <td><Badge tone={m.quantity_delta < 0 ? 'orange' : m.quantity_delta > 0 ? 'sage' : 'neutral'}>{m.type.replace(/_/g, ' ')}</Badge></td>
                        <td className={cn('text-right font-semibold', m.quantity_delta < 0 ? 'text-red-600' : m.quantity_delta > 0 ? 'text-forest' : 'text-muted')}>{m.quantity_delta > 0 ? '+' : ''}{m.quantity_delta}</td>
                        <td className="whitespace-nowrap text-right text-muted">{m.prev_qty} → {m.new_qty}</td>
                        <td className="max-w-xs text-xs">{m.reason || '—'}{m.reference_id ? <span className="block text-muted">{m.reference_type} {m.reference_id}</span> : null}</td>
                        <td className="text-xs text-muted">{m.user_name || 'System'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        )
      ) : null}

      {tab === 'suppliers' ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            {isManager ? <Button size="sm" onClick={() => { setSupEdit(null); setSupForm(emptySupplier); setSupOpen(true); }}><Plus className="h-4 w-4" aria-hidden="true" /> New supplier</Button> : <Badge>View only for your role</Badge>}
          </div>
          {(supData?.suppliers.length ?? 0) === 0 ? (
            <EmptyState title="No suppliers yet" description="Add suppliers to create purchase orders and receive stock." />
          ) : (
            <div className="card overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Supplier</th><th>Contact</th><th>Terms</th><th>Products</th><th className="text-right">Actions</th></tr></thead>
                <tbody>
                  {(supData?.suppliers || []).map((s) => (
                    <tr key={s.id}>
                      <td><p className="font-medium">{s.name}</p>{s.notes ? <p className="max-w-xs text-xs text-muted">{s.notes}</p> : null}</td>
                      <td className="text-xs">{s.contactPerson || '—'}<br />{s.email || ''}{s.email && s.phone ? ' · ' : ''}{s.phone || ''}</td>
                      <td className="text-xs">{s.paymentTerms || '—'}</td>
                      <td>{s.productCount ?? 0}</td>
                      <td className="text-right">
                        {isManager ? (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="ghost" onClick={() => { setSupEdit(s); setSupForm({ name: s.name, contactPerson: s.contactPerson || '', email: s.email || '', phone: s.phone || '', address: s.address || '', paymentTerms: s.paymentTerms || '', notes: s.notes || '' }); setSupOpen(true); }}><Pencil className="h-4 w-4" aria-hidden="true" /></Button>
                            {user?.role === 'admin' ? <Button size="sm" variant="ghost" className="text-red-600" onClick={() => deleteSupplier(s)}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button> : null}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {tab === 'purchasing' ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            {isManager ? <Button size="sm" onClick={() => { setPoOpen(true); setMessage(null); }}><Plus className="h-4 w-4" aria-hidden="true" /> New purchase order</Button> : <Badge>View only for your role</Badge>}
          </div>
          {(poData?.purchaseOrders.length ?? 0) === 0 ? (
            <EmptyState icon={<Truck className="h-7 w-7" />} title="No purchase orders yet" description="Create an order for a supplier, then confirm the received quantities to add stock." />
          ) : (
            <div className="card overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Order</th><th>Supplier</th><th>Expected</th><th>Status</th><th className="text-right">Total cost</th><th className="text-right">Actions</th></tr></thead>
                <tbody>
                  {(poData?.purchaseOrders || []).map((po) => (
                    <tr key={po.id}>
                      <td><p className="font-medium">{po.poNumber}</p><p className="text-xs text-muted">Created {formatDate(po.createdAt)}</p></td>
                      <td>{po.supplierName}</td>
                      <td className="text-muted">{po.expectedAt || '—'}</td>
                      <td><Badge tone={po.status === 'received' ? 'sage' : po.status === 'cancelled' ? 'neutral' : 'orange'}>{po.status.replace('_', ' ')}</Badge></td>
                      <td className="text-right font-semibold">{formatMoney(po.totalCostCents)}</td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="outline" onClick={() => void openPoDetail(po.id)}>{isManager && ['ordered', 'partially_received'].includes(po.status) ? 'Receive' : 'View'}</Button>
                          {isManager && ['ordered', 'draft'].includes(po.status) ? <Button size="sm" variant="ghost" className="text-red-600" onClick={() => void cancelPo(po)}>Cancel</Button> : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* Supplier modal */}
      <Modal open={supOpen} onClose={() => setSupOpen(false)} title={supEdit ? `Edit ${supEdit.name}` : 'New supplier'}>
        <form onSubmit={saveSupplier} className="space-y-4">
          <Field label="Supplier name" htmlFor="sup-name"><Input id="sup-name" required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact person" htmlFor="sup-contact"><Input id="sup-contact" value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} /></Field>
            <Field label="Email" htmlFor="sup-email"><Input id="sup-email" type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} /></Field>
            <Field label="Phone" htmlFor="sup-phone"><Input id="sup-phone" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} /></Field>
            <Field label="Payment terms" htmlFor="sup-terms"><Input id="sup-terms" placeholder="e.g. Net 30" value={supForm.paymentTerms} onChange={(e) => setSupForm({ ...supForm, paymentTerms: e.target.value })} /></Field>
          </div>
          <Field label="Address" htmlFor="sup-address"><Input id="sup-address" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} /></Field>
          <Field label="Notes" htmlFor="sup-notes"><Textarea id="sup-notes" rows={2} value={supForm.notes} onChange={(e) => setSupForm({ ...supForm, notes: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSupOpen(false)}>Cancel</Button>
            <Button type="submit" loading={supBusy}>{supEdit ? 'Save supplier' : 'Create supplier'}</Button>
          </div>
        </form>
      </Modal>

      {/* Create PO modal */}
      <Modal open={poOpen} onClose={() => setPoOpen(false)} title="New purchase order" wide>
        <form onSubmit={createPo} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Supplier" htmlFor="po-supplier">
              <Select id="po-supplier" required value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}>
                <option value="">Select supplier...</option>
                {(supData?.suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="Expected date (optional)" htmlFor="po-expected"><Input id="po-expected" type="date" value={poForm.expectedAt} onChange={(e) => setPoForm({ ...poForm, expectedAt: e.target.value })} /></Field>
          </div>
          <div>
            <p className="field-label">Items</p>
            <div className="space-y-2">
              {poForm.items.map((item, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_90px_120px_40px]">
                  <Select aria-label={`Product for line ${i + 1}`} required value={item.productId} onChange={(e) => setPoForm({ ...poForm, items: poForm.items.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)) })}>
                    <option value="">Product...</option>
                    {rows.map((r) => <option key={r.productId} value={r.productId}>{r.name} ({r.sku})</option>)}
                  </Select>
                  <Input aria-label={`Quantity for line ${i + 1}`} type="number" min="1" step="1" required value={item.quantity} onChange={(e) => setPoForm({ ...poForm, items: poForm.items.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)) })} />
                  <Input aria-label={`Unit cost for line ${i + 1}`} type="number" min="0" step="0.01" required placeholder="Unit cost $" value={item.unitCost} onChange={(e) => setPoForm({ ...poForm, items: poForm.items.map((x, j) => (j === i ? { ...x, unitCost: e.target.value } : x)) })} />
                  <Button type="button" variant="ghost" onClick={() => setPoForm({ ...poForm, items: poForm.items.filter((_, j) => j !== i) })} disabled={poForm.items.length <= 1} aria-label="Remove line"><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
                </div>
              ))}
            </div>
            <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setPoForm({ ...poForm, items: [...poForm.items, { productId: '', quantity: '1', unitCost: '' }] })}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add item</Button>
          </div>
          <Field label="Notes (optional)" htmlFor="po-notes"><Input id="po-notes" value={poForm.notes} onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })} /></Field>
          <p className="text-xs text-muted">Creating the order does not change stock. Stock increases only when you confirm received quantities.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setPoOpen(false)}>Cancel</Button>
            <Button type="submit" loading={poBusy}>Create purchase order</Button>
          </div>
        </form>
      </Modal>

      {/* PO detail modal */}
      <Modal open={!!poDetail} onClose={() => setPoDetail(null)} title={poDetail ? `Purchase order ${poDetail.poNumber}` : ''} wide>
        {poDetail ? (
          <div className="space-y-4">
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p><span className="text-muted">Supplier:</span> {poDetail.supplierName}</p>
              <p><span className="text-muted">Status:</span> <span className="capitalize">{poDetail.status.replace('_', ' ')}</span></p>
              <p><span className="text-muted">Expected:</span> {poDetail.expectedAt || '—'}</p>
              <p><span className="text-muted">Total cost:</span> {formatMoney(poDetail.totalCostCents)}</p>
            </div>
            {poDetail.notes ? <p className="rounded-xl bg-sage/50 p-3 text-sm">{poDetail.notes}</p> : null}
            {isManager && ['ordered', 'partially_received'].includes(poDetail.status) ? (
              <form onSubmit={receivePo} className="space-y-3 rounded-xl border border-forest/15 p-4">
                <h3 className="font-heading text-sm font-semibold">Confirm received quantities</h3>
                <table className="table-base">
                  <thead><tr><th>Product</th><th className="text-right">Ordered</th><th className="text-right">Already received</th><th className="w-28">Receive now</th></tr></thead>
                  <tbody>
                    {poDetail.items.map((i) => (
                      <tr key={i.id}>
                        <td><p className="font-medium">{i.productName}</p><p className="text-xs text-muted">{i.sku} · unit cost {formatMoney(i.unitCostCents)}</p></td>
                        <td className="text-right">{i.quantityOrdered}</td>
                        <td className="text-right">{i.quantityReceived}</td>
                        <td><Input aria-label={`Received quantity for ${i.productName}`} type="number" min="0" max={i.quantityOrdered - i.quantityReceived} step="1" value={receiveForm[i.id] ?? ''} onChange={(e) => setReceiveForm({ ...receiveForm, [i.id]: e.target.value })} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Field label="Receiving note (optional)" htmlFor="po-receive-note"><Input id="po-receive-note" value={receiveNote} onChange={(e) => setReceiveNote(e.target.value)} placeholder="e.g. Two cases damaged and refused" /></Field>
                <Button type="submit" loading={poBusy}>Confirm receipt and add stock</Button>
              </form>
            ) : (
              <table className="table-base">
                <thead><tr><th>Product</th><th className="text-right">Ordered</th><th className="text-right">Received</th><th className="text-right">Unit cost</th></tr></thead>
                <tbody>
                  {poDetail.items.map((i) => (
                    <tr key={i.id}>
                      <td><p className="font-medium">{i.productName}</p><p className="text-xs text-muted">{i.sku}</p></td>
                      <td className="text-right">{i.quantityOrdered}</td>
                      <td className="text-right">{i.quantityReceived}</td>
                      <td className="text-right">{formatMoney(i.unitCostCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : null}
      </Modal>
    </>
  );
}

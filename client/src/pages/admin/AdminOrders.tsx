import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, RotateCcw, Truck } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Field, Input, LoadingBlock, Modal, Pagination, Select, cn } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage } from '../../lib/api';
import { FULFILLMENT_LABELS, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, STATUS_TONES, formatDate, formatMoney } from '../../lib/format';
import type { OrderView } from '../../lib/types';
import { AdminPageTitle } from './AdminLayout';

interface OrderRow {
  id: number;
  orderNumber: string;
  status: string;
  statusLabel: string;
  paymentStatus: string;
  fulfillmentMethod: string | null;
  customerName: string;
  customerEmail: string;
  totalCents: number;
  refundedCents: number;
  paymentMethod: string | null;
  createdAt: string;
  paidAt: string | null;
}

const NEXT_STATUSES: Record<string, string[]> = {
  paid: ['processing', 'shipped'],
  processing: ['packed', 'shipped'],
  packed: ['shipped'],
  shipped: ['in_transit', 'delivered'],
  in_transit: ['delivered'],
};

const STATUS_LABELS: Record<string, string> = { processing: 'Processing', packed: 'Packed', shipped: 'Shipped', in_transit: 'In Transit', delivered: 'Delivered' };

export default function AdminOrders() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const isManager = user?.role === 'admin' || user?.role === 'manager';
  const [view, setView] = useState<'orders' | 'refunds'>('orders');
  const [filters, setFilters] = useState({ search: searchParams.get('q') || '', status: 'all', paymentStatus: 'all', from: '', to: '' });
  const [applied, setApplied] = useState({ ...filters, page: 1 });
  const [detail, setDetail] = useState<OrderView | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'text'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [fulfill, setFulfill] = useState({ status: '', trackingNumber: '', carrier: '', message: '' });
  const [refund, setRefund] = useState({ amount: '', reason: '', restock: false });

  const { data, isLoading } = useQuery({
    queryKey: ['admin-orders', applied],
    queryFn: () =>
      api<{ orders: OrderRow[]; total: number; page: number; totalPages: number }>(
        `/api/admin/orders?search=${encodeURIComponent(applied.search)}&status=${applied.status}&paymentStatus=${applied.paymentStatus}${applied.from ? `&from=${applied.from}` : ''}${applied.to ? `&to=${applied.to}` : ''}&page=${applied.page}&pageSize=20`,
      ),
  });
  const { data: refundData } = useQuery({ queryKey: ['admin-refunds'], queryFn: () => api<{ refunds: { id: number; orderNumber: string; amountCents: number; reason: string | null; restock: boolean; stripeRefundId: string | null; createdByName: string | null; createdAt: string }[] }>('/api/admin/refunds') });

  async function openOrder(orderNumber: string) {
    setMessage(null);
    try {
      const res = await api<{ order: OrderView }>(`/api/admin/orders/${orderNumber}`);
      setDetail(res.order);
      const next = NEXT_STATUSES[res.order.status] || [];
      setFulfill({ status: next[0] || '', trackingNumber: res.order.tracking.number || '', carrier: res.order.tracking.carrier || '', message: '' });
      setRefund({ amount: ((res.order.totalCents - res.order.refundedCents) / 100).toFixed(2), reason: '', restock: false });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  async function submitFulfillment(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !fulfill.status) return;
    setBusy('fulfill');
    setMessage(null);
    try {
      await api(`/api/admin/orders/${detail.orderNumber}/fulfillment`, { method: 'POST', body: { status: fulfill.status, trackingNumber: fulfill.trackingNumber || null, carrier: fulfill.carrier || null, message: fulfill.message || null } });
      setMessage({ tone: 'success', text: `Order status updated to ${STATUS_LABELS[fulfill.status]}. A customer email is queued.` });
      await openOrder(detail.orderNumber);
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy('');
    }
  }

  async function submitRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    if (!window.confirm(`Refund ${refund.amount} on order ${detail.orderNumber}? The card refund is sent through Stripe when the order has a card payment.`)) return;
    setBusy('refund');
    setMessage(null);
    try {
      await api(`/api/admin/orders/${detail.orderNumber}/refund`, { method: 'POST', body: { amountCents: Math.round(Number(refund.amount) * 100), reason: refund.reason, restock: refund.restock } });
      setMessage({ tone: 'success', text: 'Refund recorded.' });
      await openOrder(detail.orderNumber);
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-refunds'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy('');
    }
  }

  const orders = data?.orders ?? [];

  return (
    <>
      <AdminPageTitle title="Orders & Refunds" description="All orders come from the online shop. Only paid orders move to fulfillment. Refunds need a manager or administrator and are recorded with the user, reason and stock action." />

      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setView('orders')} className={cn('rounded-full px-4 py-2 text-sm font-medium', view === 'orders' ? 'bg-forest text-white' : 'bg-white text-charcoal/80 hover:bg-sage')}>Orders</button>
        <button type="button" onClick={() => setView('refunds')} className={cn('rounded-full px-4 py-2 text-sm font-medium', view === 'refunds' ? 'bg-forest text-white' : 'bg-white text-charcoal/80 hover:bg-sage')}>Refund history</button>
      </div>

      {message && !detail ? <Alert tone={message.tone === 'text' ? 'info' : message.tone} className="mb-4">{message.text}</Alert> : null}

      {view === 'orders' ? (
        <>
          <form
            className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-7 lg:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              const next = { ...filters, page: 1 };
              setApplied(next);
              setSearchParams(filters.search ? { q: filters.search } : {});
            }}
          >
            <Field label="Search" htmlFor="ao-search" className="lg:col-span-2"><Input id="ao-search" placeholder="Order number, customer, email" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} /></Field>
            <Field label="Status" htmlFor="ao-status"><Select id="ao-status" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}><option value="all">All</option>{Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Payment" htmlFor="ao-pay"><Select id="ao-pay" value={filters.paymentStatus} onChange={(e) => setFilters({ ...filters, paymentStatus: e.target.value })}><option value="all">All</option>{Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="From" htmlFor="ao-from"><Input id="ao-from" type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></Field>
            <Field label="To" htmlFor="ao-to"><Input id="ao-to" type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></Field>
            <div className="lg:col-span-7"><Button type="submit" size="sm">Apply filters</Button></div>
          </form>

          {isLoading ? (
            <LoadingBlock />
          ) : orders.length === 0 ? (
            <EmptyState title="No orders match" description="Change the filters or wait for the first order." />
          ) : (
            <div className="card overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Payment</th><th className="text-right">Total</th><th /></tr></thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td><p className="font-medium">{o.orderNumber}</p><p className="text-xs text-muted">{formatDate(o.createdAt, true)}</p></td>
                      <td><p className="text-sm">{o.customerName}</p><p className="text-xs text-muted">{o.customerEmail || '—'}</p></td>
                      <td><Badge className={STATUS_TONES[o.status]}>{ORDER_STATUS_LABELS[o.status] || o.status}</Badge>{o.fulfillmentMethod ? <p className="mt-1 text-[11px] text-muted">{FULFILLMENT_LABELS[o.fulfillmentMethod]}</p> : null}</td>
                      <td><Badge className={STATUS_TONES[o.paymentStatus]}>{PAYMENT_STATUS_LABELS[o.paymentStatus] || o.paymentStatus}</Badge>{o.refundedCents > 0 ? <p className="mt-1 text-[11px] text-muted">Refunded {formatMoney(o.refundedCents)}</p> : null}</td>
                      <td className="text-right font-semibold">{formatMoney(o.totalCents)}</td>
                      <td className="text-right"><Button size="sm" variant="outline" onClick={() => void openOrder(o.orderNumber)}><Eye className="h-4 w-4" aria-hidden="true" /> Open</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data ? <Pagination page={data.page} totalPages={data.totalPages} onChange={(page) => setApplied({ ...applied, page })} /> : null}
        </>
      ) : (
        <div className="card overflow-x-auto">
          {(refundData?.refunds.length ?? 0) === 0 ? (
            <p className="p-6 text-sm text-muted">No refunds have been issued yet.</p>
          ) : (
            <table className="table-base">
              <thead><tr><th>Date</th><th>Order</th><th>Reason</th><th>Restocked</th><th>By</th><th>Stripe refund</th><th className="text-right">Amount</th></tr></thead>
              <tbody>
                {(refundData?.refunds || []).map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-muted">{formatDate(r.createdAt, true)}</td>
                    <td className="font-medium">{r.orderNumber}</td>
                    <td className="max-w-xs text-xs">{r.reason || '—'}</td>
                    <td>{r.restock ? 'Yes' : 'No'}</td>
                    <td className="text-xs text-muted">{r.createdByName || (r.stripeRefundId ? 'Automatic' : '—')}</td>
                    <td className="text-xs text-muted">{r.stripeRefundId || 'Manual / cash'}</td>
                    <td className="text-right font-semibold">{formatMoney(r.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Order ${detail.orderNumber}` : ''} wide>
        {detail ? (
          <div className="space-y-5">
            {message ? <Alert tone={message.tone === 'text' ? 'info' : message.tone}>{message.text}</Alert> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={STATUS_TONES[detail.status]}>{ORDER_STATUS_LABELS[detail.status] || detail.status}</Badge>
              <Badge className={STATUS_TONES[detail.paymentStatus]}>{PAYMENT_STATUS_LABELS[detail.paymentStatus] || detail.paymentStatus}</Badge>
              {detail.fulfillmentMethod ? <Badge tone="sage">{FULFILLMENT_LABELS[detail.fulfillmentMethod]}</Badge> : null}
            </div>

            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p><span className="text-muted">Placed:</span> {formatDate(detail.createdAt, true)}</p>
              <p><span className="text-muted">Customer:</span> {detail.customer.name} · {detail.customer.email}{detail.customer.phone ? ` · ${detail.customer.phone}` : ''}</p>
              {detail.shipping.line1 ? <p className="sm:col-span-2"><span className="text-muted">Ship to:</span> {detail.shipping.line1}{detail.shipping.line2 ? `, ${detail.shipping.line2}` : ''}, {detail.shipping.city}, {detail.shipping.state} {detail.shipping.zip}</p> : null}
              {detail.deliveryInstructions ? <p className="sm:col-span-2"><span className="text-muted">Instructions:</span> {detail.deliveryInstructions}</p> : null}
              {detail.tracking.number ? <p><span className="text-muted">Tracking:</span> {detail.tracking.number} {detail.tracking.carrier ? `(${detail.tracking.carrier})` : ''}</p> : null}
              {detail.paidAt ? <p><span className="text-muted">Paid:</span> {formatDate(detail.paidAt, true)}</p> : null}
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 font-heading text-sm font-semibold">Items</h3>
                <table className="table-base">
                  <thead><tr><th>Item</th><th className="text-right">Qty</th><th className="text-right">Total</th></tr></thead>
                  <tbody>
                    {detail.items.map((i) => (
                      <tr key={i.id}>
                        <td><p className="font-medium">{i.name}</p><p className="text-xs text-muted">{i.sku} · {formatMoney(i.unitPriceCents)} each{i.lineDiscountCents > 0 ? ` · discount –${formatMoney(i.lineDiscountCents)}` : ''}</p></td>
                        <td className="text-right">{i.quantity}</td>
                        <td className="text-right">{formatMoney(i.lineTotalCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <dl className="mt-3 space-y-1 text-sm">
                  <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(detail.subtotalCents)}</dd></div>
                  {detail.discountCents > 0 ? <div className="flex justify-between"><dt className="text-muted">Discount {detail.discountCode ? `(${detail.discountCode})` : ''}</dt><dd>–{formatMoney(detail.discountCents)}</dd></div> : null}
                  {detail.loyaltyDiscountCents > 0 ? <div className="flex justify-between"><dt className="text-muted">Loyalty redemption</dt><dd>–{formatMoney(detail.loyaltyDiscountCents)}</dd></div> : null}
                  <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd>{formatMoney(detail.shippingCents)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Tax{detail.taxRateBps > 0 ? ` (${(detail.taxRateBps / 100).toFixed(2)}%)` : ''}</dt><dd>{formatMoney(detail.taxCents)}</dd></div>
                  <div className="flex justify-between font-heading text-base font-semibold"><dt>Total</dt><dd className="text-forest">{formatMoney(detail.totalCents)}</dd></div>
                  {detail.refundedCents > 0 ? <div className="flex justify-between text-red-600"><dt>Refunded</dt><dd>–{formatMoney(detail.refundedCents)}</dd></div> : null}
                </dl>
                {detail.taxNote ? <p className="mt-2 text-xs text-muted">{detail.taxNote}</p> : null}
              </div>

              <div>
                <h3 className="mb-2 font-heading text-sm font-semibold">Recorded events</h3>
                <ol className="max-h-52 space-y-2 overflow-y-auto pr-1 text-xs">
                  {detail.events.map((e) => (
                    <li key={e.id} className="rounded-lg bg-sage/40 p-2.5">
                      <p className="text-charcoal">{e.message}</p>
                      <p className="mt-0.5 text-muted">{formatDate(e.createdAt, true)}{e.by ? ` · ${e.by}` : ''}{!e.visibleToCustomer ? ' · internal' : ''}</p>
                    </li>
                  ))}
                </ol>
                {detail.refunds.length > 0 ? (
                  <>
                    <h3 className="mb-2 mt-4 font-heading text-sm font-semibold">Refunds on this order</h3>
                    <ul className="space-y-1 text-xs">
                      {detail.refunds.map((r) => (
                        <li key={r.id} className="flex justify-between gap-2 border-b border-charcoal/5 pb-1"><span>{formatMoney(r.amountCents)} · {r.reason}{r.restock ? ' · restocked' : ''}</span><span className="text-muted">{formatDate(r.createdAt)}</span></li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            </div>

            {['paid', 'partially_refunded'].includes(detail.paymentStatus) && (NEXT_STATUSES[detail.status] || []).length > 0 ? (
              <form onSubmit={submitFulfillment} className="rounded-xl border border-forest/15 p-4">
                <h3 className="flex items-center gap-2 font-heading text-sm font-semibold"><Truck className="h-4 w-4 text-forest" aria-hidden="true" /> Update fulfillment</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="New status" htmlFor="of-status">
                    <Select id="of-status" value={fulfill.status} onChange={(e) => setFulfill({ ...fulfill, status: e.target.value })}>
                      {(NEXT_STATUSES[detail.status] || []).map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                    </Select>
                  </Field>
                  <Field label="Tracking number (optional)" htmlFor="of-tracking"><Input id="of-tracking" value={fulfill.trackingNumber} onChange={(e) => setFulfill({ ...fulfill, trackingNumber: e.target.value })} /></Field>
                  <Field label="Carrier (optional)" htmlFor="of-carrier"><Input id="of-carrier" value={fulfill.carrier} onChange={(e) => setFulfill({ ...fulfill, carrier: e.target.value })} placeholder="e.g. USPS, UPS" /></Field>
                  <Field label="Customer note (optional)" htmlFor="of-msg"><Input id="of-msg" value={fulfill.message} onChange={(e) => setFulfill({ ...fulfill, message: e.target.value })} /></Field>
                </div>
                <p className="mt-2 text-xs text-muted">Only show tracking numbers and events that are real. Carrier scans are not integrated yet, so the store enters tracking numbers manually.</p>
                <Button type="submit" size="sm" className="mt-3" loading={busy === 'fulfill'}>Save fulfillment update</Button>
              </form>
            ) : null}

            {isManager && ['paid', 'partially_refunded'].includes(detail.paymentStatus) ? (
              <form onSubmit={submitRefund} className="rounded-xl border border-red-200 bg-red-50/40 p-4">
                <h3 className="flex items-center gap-2 font-heading text-sm font-semibold text-red-700"><RotateCcw className="h-4 w-4" aria-hidden="true" /> Issue a refund</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Refund amount ($)" htmlFor="of-refund-amount"><Input id="of-refund-amount" type="number" min="0.01" step="0.01" required value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} /></Field>
                  <Field label="Reason" htmlFor="of-refund-reason" className="lg:col-span-2"><Input id="of-refund-reason" required minLength={3} value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} placeholder="Why is this refund being issued?" /></Field>
                  <div className="flex items-end gap-2">
                    <label className="flex items-center gap-2 pb-2 text-xs"><input type="checkbox" checked={refund.restock} onChange={(e) => setRefund({ ...refund, restock: e.target.checked })} className="h-4 w-4 accent-forest" /> Restock (full refund only)</label>
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted">
                  {detail.paymentMethod === 'card'
                    ? 'This order was paid by card. The refund is sent to Stripe first; if Stripe rejects it, nothing is recorded.'
                    : 'No card processor is linked to this payment. Check the payment record before you record the refund.'}
                </p>
                <Button type="submit" size="sm" variant="danger" className="mt-3" loading={busy === 'refund'}>Record refund</Button>
              </form>
            ) : null}

            {detail.status === 'pending_payment' ? <Alert tone="warning">This order is still waiting for payment. Stock is reserved until {formatDate(detail.reservationExpiresAt, true)}. It will be cancelled automatically if payment is not confirmed.</Alert> : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}

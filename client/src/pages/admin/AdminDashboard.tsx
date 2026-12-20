import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowDownRight, BadgeCheck, Ban, Clock, DollarSign, Package, ShoppingBag, Users } from 'lucide-react';
import { Alert, Badge, Button, Field, Input, LoadingBlock } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, STATUS_TONES, formatDate, formatMoney } from '../../lib/format';
import { AdminPageTitle } from './AdminLayout';

interface Dashboard {
  range: { from: string; to: string };
  verified: { grossSalesCents: number; refundsCents: number; netRevenueCents: number; paidOrders: number };
  unverified: { unpaidOrdersTotalCents: number; unpaidOrdersCount: number; cancelledOrdersCount: number; totalOrdersCount: number };
  today: { grossCents: number; refundsCents: number; netCents: number; paidOrders: number };
  month: { grossCents: number; refundsCents: number; netCents: number; paidOrders: number };
  counts: { customers: number; staff: number; products: number; lowStock: number; outOfStock: number; pendingPaymentOrders: number; pendingFulfillmentOrders: number };
  series: { day: string; revenue: number; refunds: number; orders: number; netRevenueCents: number }[];
  topProducts: { productId: number; name: string; units: number; revenueCents: number }[];
  recentOrders: { orderNumber: string; status: string; paymentStatus: string; totalCents: number; customerName: string; createdAt: string }[];
  lowStock: { id: number; name: string; sku: string; available: number; low_stock_threshold: number }[];
  outOfStock: { id: number; name: string; sku: string; available: number }[];
  pendingPaymentNote: string;
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function AdminDashboard() {
  const defaultTo = isoDay(new Date());
  const defaultFrom = isoDay(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000));
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [applied, setApplied] = useState({ from: defaultFrom, to: defaultTo });

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-dashboard', applied],
    queryFn: () => api<Dashboard>(`/api/admin/dashboard?from=${applied.from}&to=${applied.to}`),
  });

  const chartData = (data?.series ?? []).map((s) => ({
    day: s.day.slice(5),
    Revenue: s.revenue / 100,
    Refunds: -s.refunds / 100,
  }));

  return (
    <>
      <AdminPageTitle title="Business overview" description="Figures come from real database records. Only orders with a verified payment count as revenue. Unpaid, cancelled and refunded amounts are shown separately." />

      <form
        className="card mb-5 flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied({ from, to });
        }}
      >
        <Field label="From" htmlFor="dash-from"><Input id="dash-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To" htmlFor="dash-to"><Input id="dash-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Button type="submit" size="sm">Apply dates</Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            const t = isoDay(new Date());
            const f = isoDay(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000));
            setFrom(f);
            setTo(t);
            setApplied({ from: f, to: t });
          }}
        >
          Last 30 days
        </Button>
        <span className="ml-auto text-xs text-muted">Period: {applied.from} to {applied.to} (UTC dates)</span>
      </form>

      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {isLoading || !data ? (
        <LoadingBlock label="Loading dashboard..." />
      ) : (
        <div className="space-y-5">
          <Alert tone="info">{data.pendingPaymentNote}</Alert>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card p-5">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><BadgeCheck className="h-4 w-4 text-forest" aria-hidden="true" /> Net verified revenue</p>
              <p className="mt-2 font-heading text-2xl font-semibold text-forest">{formatMoney(data.verified.netRevenueCents)}</p>
              <p className="mt-1 text-xs text-muted">Gross {formatMoney(data.verified.grossSalesCents)} − refunds {formatMoney(data.verified.refundsCents)}</p>
              <p className="mt-1 text-xs text-muted">{data.verified.paidOrders} paid order{data.verified.paidOrders === 1 ? '' : 's'}</p>
            </div>
            <div className="card p-5">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><ShoppingBag className="h-4 w-4 text-forest" aria-hidden="true" /> Paid orders</p>
              <p className="mt-2 font-heading text-2xl font-semibold">{data.verified.paidOrders}</p>
              <p className="mt-1 text-xs text-muted">Average order {formatMoney(data.verified.paidOrders > 0 ? Math.round(data.verified.grossSalesCents / data.verified.paidOrders) : 0)}</p>
            </div>
            <div className="card p-5">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><DollarSign className="h-4 w-4 text-orange-dark" aria-hidden="true" /> Today / this month (net)</p>
              <p className="mt-2 font-heading text-2xl font-semibold">{formatMoney(data.today.netCents)}</p>
              <p className="mt-1 text-xs text-muted">This month: {formatMoney(data.month.netCents)} ({data.month.paidOrders} orders)</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><Ban className="h-4 w-4 text-orange-dark" aria-hidden="true" /> Not revenue</p>
              <p className="mt-1.5 text-sm"><Clock className="mr-1 inline h-4 w-4" aria-hidden="true" />{data.counts.pendingPaymentOrders} order(s) waiting for payment</p>
              <p className="mt-1 text-xs text-muted">Unpaid total in period: {formatMoney(data.unverified.unpaidOrdersTotalCents)} · cancelled: {data.unverified.cancelledOrdersCount}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">To fulfill</p>
              <p className="mt-1.5 font-heading text-2xl font-semibold">{data.counts.pendingFulfillmentOrders}</p>
              <p className="text-xs text-muted">Paid orders in Paid or Processing</p>
              <Link to="/admin/orders" className="mt-1 inline-block text-xs font-medium text-forest hover:underline">Open orders →</Link>
            </div>
            <div className="card p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Customers / products</p>
              <p className="mt-1.5 font-heading text-2xl font-semibold">{data.counts.customers} <span className="text-base font-normal text-muted">/</span> {data.counts.products}</p>
              <p className="text-xs text-muted">{data.counts.staff} staff accounts</p>
              <Link to="/admin/products" className="mt-1 inline-block text-xs font-medium text-forest hover:underline">Manage products →</Link>
            </div>
            <div className="card p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><AlertTriangle className="h-4 w-4 text-orange-dark" aria-hidden="true" /> Stock alerts</p>
              <p className="mt-1.5 font-heading text-2xl font-semibold">{data.counts.lowStock + data.counts.outOfStock}</p>
              <p className="text-xs text-muted">{data.counts.lowStock} low · {data.counts.outOfStock} out of stock</p>
              <Link to="/admin/inventory" className="mt-1 inline-block text-xs font-medium text-forest hover:underline">Open inventory →</Link>
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
            <section className="card p-5">
              <h3 className="font-heading text-base font-semibold">Verified sales by day (USD)</h3>
              <p className="mb-3 text-xs text-muted">Revenue from paid online orders, with refunds shown below zero.</p>
              {chartData.length === 0 ? (
                <p className="rounded-xl border border-dashed border-charcoal/15 p-8 text-center text-sm text-muted">No verified paid sales in this period yet.</p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5eee8" />
                      <XAxis dataKey="day" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis fontSize={11} tickLine={false} axisLine={false} width={54} tickFormatter={(v: number) => `$${v}`} />
                      <Tooltip formatter={(value: number) => `$${Number(value).toFixed(2)}`} />
                      <Area type="monotone" dataKey="Revenue" stroke="#245C45" fill="#245C45" fillOpacity={0.25} />
                      <Area type="monotone" dataKey="Refunds" stroke="#F4A261" fill="#F4A261" fillOpacity={0.35} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="card p-5">
              <h3 className="font-heading text-base font-semibold">Top products in period</h3>
              {data.topProducts.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No paid sales in this period.</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {data.topProducts.map((p) => (
                    <li key={p.productId} className="flex items-start justify-between gap-3 text-sm">
                      <div>
                        <p className="font-medium text-charcoal">{p.name}</p>
                        <p className="text-xs text-muted">{p.units} unit(s) sold</p>
                      </div>
                      <span className="font-semibold text-forest">{formatMoney(p.revenueCents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className="card p-5">
              <h3 className="flex items-center gap-2 font-heading text-base font-semibold"><Package className="h-4 w-4 text-forest" aria-hidden="true" /> Low stock</h3>
              {data.lowStock.length === 0 && data.outOfStock.length === 0 ? (
                <p className="mt-3 text-sm text-muted">All products are above their low-stock threshold.</p>
              ) : (
                <ul className="mt-3 divide-y divide-charcoal/8 text-sm">
                  {[...data.outOfStock, ...data.lowStock].slice(0, 10).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                      <div>
                        <p className="font-medium">{p.name}</p>
                        <p className="text-xs text-muted">{p.sku}</p>
                      </div>
                      <Badge tone={p.available <= 0 ? 'red' : 'orange'}>{p.available <= 0 ? 'Out of stock' : `${p.available} available`}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-base font-semibold">Recent orders</h3>
                <Link to="/admin/orders" className="text-xs font-medium text-forest hover:underline">All orders →</Link>
              </div>
              {data.recentOrders.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No orders yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-charcoal/8 text-sm">
                  {data.recentOrders.map((o) => (
                    <li key={o.orderNumber} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <Link to={`/admin/orders?q=${o.orderNumber}`} className="font-medium text-forest hover:underline">{o.orderNumber}</Link>
                        <p className="text-xs text-muted">{o.customerName} · {formatDate(o.createdAt, true)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge className={STATUS_TONES[o.status]}>{ORDER_STATUS_LABELS[o.status] || o.status}</Badge>
                        <span className="text-xs text-muted">{PAYMENT_STATUS_LABELS[o.paymentStatus] || o.paymentStatus}</span>
                        <span className="font-semibold">{formatMoney(o.totalCents)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <p className="flex items-center gap-1.5 text-xs text-muted"><Users className="h-3.5 w-3.5" aria-hidden="true" /> Need a full export? Open <Link to="/admin/reports" className="font-medium text-forest hover:underline">Reports</Link> for CSV and PDF downloads.<ArrowDownRight className="hidden" aria-hidden="true" /></p>
        </div>
      )}
    </>
  );
}

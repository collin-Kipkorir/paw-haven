import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import { Alert, Button, Field, Input, LoadingBlock, Select } from '../../components/ui';
import { api, downloadFile, errorMessage } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { AdminPageTitle } from './AdminLayout';

interface SalesRow { period: string; orders: number; grossCents: number; refundsCents: number; netCents: number; averageOrderCents: number; taxCents: number }
interface ProductRow { productId: number; name: string; sku: string; unitsSold: number; revenueCents: number; orders: number }
interface InvRow { productId: number; name: string; sku: string; quantity: number; reserved: number; available: number; lowStockThreshold: number; costValueCents: number; retailValueCents: number }

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function AdminReports() {
  const defaultTo = isoDay(new Date());
  const defaultFrom = isoDay(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000));
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [groupBy, setGroupBy] = useState('day');
  const [applied, setApplied] = useState({ from: defaultFrom, to: defaultTo, groupBy: 'day' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const { data: sales, isLoading: salesLoading } = useQuery({
    queryKey: ['report-sales', applied],
    queryFn: () => api<{ rows: SalesRow[] }>(`/api/admin/reports/sales?from=${applied.from}&to=${applied.to}&groupBy=${applied.groupBy}`),
  });
  const { data: products, isLoading: prodLoading } = useQuery({
    queryKey: ['report-products', applied],
    queryFn: () => api<{ rows: ProductRow[] }>(`/api/admin/reports/products?from=${applied.from}&to=${applied.to}`),
  });
  const { data: inventory, isLoading: invLoading } = useQuery({
    queryKey: ['report-inventory'],
    queryFn: () => api<{ rows: InvRow[]; totals: { totalUnits: number; costValueCents: number; retailValueCents: number }; lowStock: InvRow[]; outOfStock: InvRow[] }>('/api/admin/reports/inventory'),
  });

  async function download(type: 'sales' | 'products' | 'inventory', format: 'csv' | 'pdf') {
    setError('');
    setBusy(`${type}-${format}`);
    try {
      const qs = `type=${type}&format=${format}&from=${applied.from}&to=${applied.to}${format === 'pdf' ? `&groupBy=${applied.groupBy}` : ''}`;
      const name = format === 'pdf' ? `pawhaven_report_${applied.from}_to_${applied.to}.pdf` : `pawhaven_${type}_${applied.from}_to_${applied.to}.csv`;
      await downloadFile(`/api/admin/reports/export?${qs}`, name);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  }

  const salesRows = sales?.rows ?? [];

  return (
    <>
      <AdminPageTitle title="Reports & Exports" description="Reports use real database rows only. Revenue counts verified paid orders minus refunds. Unpaid and cancelled orders are excluded. Dates are UTC days." />

      <form
        className="card mb-5 flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied({ from, to, groupBy });
        }}
      >
        <Field label="From" htmlFor="rp-from"><Input id="rp-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To" htmlFor="rp-to"><Input id="rp-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Group sales by" htmlFor="rp-group">
          <Select id="rp-group" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </Select>
        </Field>
        <Button type="submit" size="sm">Run report</Button>
        <span className="ml-auto text-xs text-muted">Showing {applied.from} to {applied.to}</span>
      </form>

      {error ? <Alert tone="error" className="mb-4">{error}</Alert> : null}

      <div className="mb-4 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" loading={busy === 'sales-csv'} onClick={() => void download('sales', 'csv')}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Sales CSV</Button>
        <Button size="sm" variant="outline" loading={busy === 'products-csv'} onClick={() => void download('products', 'csv')}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Products CSV</Button>
        <Button size="sm" variant="outline" loading={busy === 'inventory-csv'} onClick={() => void download('inventory', 'csv')}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Inventory CSV</Button>
        <Button size="sm" loading={busy === 'sales-pdf'} onClick={() => void download('sales', 'pdf')}><FileText className="h-3.5 w-3.5" aria-hidden="true" /> Summary PDF (sales + products + inventory)</Button>
      </div>

      <div className="space-y-6">
        <section className="card overflow-x-auto">
          <div className="border-b border-charcoal/8 px-5 py-4"><h3 className="font-heading text-base font-semibold">Sales by {applied.groupBy}</h3></div>
          {salesLoading ? <LoadingBlock /> : salesRows.length === 0 ? (
            <p className="p-5 text-sm text-muted">No verified paid sales in this period.</p>
          ) : (
            <table className="table-base">
              <thead><tr><th>Period</th><th className="text-right">Paid orders</th><th className="text-right">Gross</th><th className="text-right">Refunds</th><th className="text-right">Net</th><th className="text-right">Avg order</th><th className="text-right">Tax collected</th></tr></thead>
              <tbody>
                {salesRows.map((r) => (
                  <tr key={r.period}>
                    <td className="font-medium">{r.period}</td>
                    <td className="text-right">{r.orders}</td>
                    <td className="text-right">{formatMoney(r.grossCents)}</td>
                    <td className="text-right text-red-600">{r.refundsCents > 0 ? `–${formatMoney(r.refundsCents)}` : formatMoney(0)}</td>
                    <td className="text-right font-semibold text-forest">{formatMoney(r.netCents)}</td>
                    <td className="text-right">{formatMoney(r.averageOrderCents)}</td>
                    <td className="text-right text-muted">{formatMoney(r.taxCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card overflow-x-auto">
          <div className="border-b border-charcoal/8 px-5 py-4"><h3 className="font-heading text-base font-semibold">Product performance in period</h3></div>
          {prodLoading ? <LoadingBlock /> : (products?.rows.length ?? 0) === 0 ? (
            <p className="p-5 text-sm text-muted">No product sales in this period.</p>
          ) : (
            <table className="table-base">
              <thead><tr><th>Product</th><th>SKU</th><th className="text-right">Units sold</th><th className="text-right">Orders</th><th className="text-right">Revenue</th></tr></thead>
              <tbody>
                {(products?.rows || []).map((r) => (
                  <tr key={r.productId}>
                    <td className="font-medium">{r.name}</td>
                    <td className="text-muted">{r.sku}</td>
                    <td className="text-right">{r.unitsSold}</td>
                    <td className="text-right">{r.orders}</td>
                    <td className="text-right font-semibold text-forest">{formatMoney(r.revenueCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card overflow-x-auto">
          <div className="border-b border-charcoal/8 px-5 py-4">
            <h3 className="font-heading text-base font-semibold">Inventory valuation (current stock)</h3>
            {inventory ? <p className="mt-1 text-xs text-muted">{inventory.totals.totalUnits} units · cost value {formatMoney(inventory.totals.costValueCents)} · retail value {formatMoney(inventory.totals.retailValueCents)} · {inventory.lowStock.length} low · {inventory.outOfStock.length} out of stock</p> : null}
          </div>
          {invLoading || !inventory ? <LoadingBlock /> : (
            <table className="table-base">
              <thead><tr><th>Product</th><th>SKU</th><th className="text-right">On hand</th><th className="text-right">Reserved</th><th className="text-right">Available</th><th className="text-right">Cost value</th><th className="text-right">Retail value</th></tr></thead>
              <tbody>
                {inventory.rows.map((r) => (
                  <tr key={r.productId}>
                    <td className="font-medium">{r.name}</td>
                    <td className="text-muted">{r.sku}</td>
                    <td className="text-right">{r.quantity}</td>
                    <td className="text-right">{r.reserved}</td>
                    <td className={`text-right font-semibold ${r.available <= 0 ? 'text-red-600' : r.available <= r.lowStockThreshold ? 'text-orange-dark' : ''}`}>{r.available}</td>
                    <td className="text-right">{formatMoney(r.costValueCents)}</td>
                    <td className="text-right">{formatMoney(r.retailValueCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye } from 'lucide-react';
import { Badge, Button, EmptyState, Field, Input, LoadingBlock, Modal, Pagination } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, STATUS_TONES, formatDate, formatMoney } from '../../lib/format';
import { AdminPageTitle } from './AdminLayout';

interface CustomerRow {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
  active: boolean;
  loyaltyPoints: number;
  orderCount: number;
  netSpentCents: number;
  lastOrderAt: string | null;
  createdAt: string;
}

interface CustomerDetail {
  customer: CustomerRow & { notificationPrefs: Record<string, boolean> };
  orders: { orderNumber: string; channel: string; status: string; paymentStatus: string; totalCents: number; refundedCents: number; createdAt: string }[];
  pets: { name: string; species: string; breed: string | null; birth_date: string | null }[];
  addresses: { label: string; full_name: string; line1: string; city: string; state: string; zip: string }[];
}

export default function AdminCustomers() {
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState({ search: '', page: 1 });
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-customers', applied],
    queryFn: () => api<{ customers: CustomerRow[]; total: number; page: number; totalPages: number }>(`/api/admin/customers?search=${encodeURIComponent(applied.search)}&page=${applied.page}&pageSize=25`),
  });

  async function openCustomer(id: number) {
    setError('');
    try {
      const res = await api<CustomerDetail>(`/api/admin/customers/${id}`);
      setDetail(res);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <AdminPageTitle title="Customers" description="Customer records with real order history. The API returns only the details needed for support and hides staff-only audit data from non-managers." />
      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
      <form
        className="card mb-4 flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied({ search: search.trim(), page: 1 });
        }}
      >
        <Field label="Search customers" htmlFor="cust-search" className="min-w-64 flex-1"><Input id="cust-search" placeholder="Name, email or phone" value={search} onChange={(e) => setSearch(e.target.value)} /></Field>
        <Button type="submit" size="sm" variant="outline">Search</Button>
      </form>

      {isLoading ? (
        <LoadingBlock />
      ) : (data?.customers.length ?? 0) === 0 ? (
        <EmptyState title="No customers found" description="Customers appear here after they create an account." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Customer</th><th>Contact</th><th className="text-right">Orders</th><th className="text-right">Net spent</th><th className="text-right">Points</th><th>Last order</th><th /></tr></thead>
            <tbody>
              {(data?.customers || []).map((c) => (
                <tr key={c.id}>
                  <td><p className="font-medium">{c.name}</p><p className="text-xs text-muted">Joined {formatDate(c.createdAt)} {c.emailVerified ? '· verified' : '· not verified'}</p></td>
                  <td className="text-xs">{c.email}{c.phone ? <><br />{c.phone}</> : null}</td>
                  <td className="text-right">{c.orderCount}</td>
                  <td className="text-right font-semibold">{formatMoney(c.netSpentCents)}</td>
                  <td className="text-right">{c.loyaltyPoints}</td>
                  <td className="text-muted">{c.lastOrderAt ? formatDate(c.lastOrderAt) : '—'}</td>
                  <td className="text-right"><Button size="sm" variant="outline" onClick={() => void openCustomer(c.id)}><Eye className="h-4 w-4" aria-hidden="true" /> View</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data ? <Pagination page={data.page} totalPages={data.totalPages} onChange={(page) => setApplied({ ...applied, page })} /> : null}

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? detail.customer.name : ''} wide>
        {detail ? (
          <div className="space-y-4 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <p><span className="text-muted">Email:</span> {detail.customer.email} {detail.customer.emailVerified ? '(verified)' : '(not verified)'}</p>
              <p><span className="text-muted">Phone:</span> {detail.customer.phone || '—'}</p>
              <p><span className="text-muted">Joined:</span> {formatDate(detail.customer.createdAt)}</p>
              <p><span className="text-muted">Reward points:</span> {detail.customer.loyaltyPoints}</p>
              <p><span className="text-muted">Order updates:</span> {detail.customer.notificationPrefs?.orderUpdates === false ? 'off' : 'on'} · <span className="text-muted">Promotions:</span> {detail.customer.notificationPrefs?.promotions ? 'on' : 'off'}</p>
            </div>
            <div>
              <h3 className="mb-2 font-heading font-semibold">Orders</h3>
              {detail.orders.length === 0 ? <p className="text-muted">No orders.</p> : (
                <table className="table-base">
                  <thead><tr><th>Order</th><th>Date</th><th>Channel</th><th>Status</th><th>Payment</th><th className="text-right">Total</th><th className="text-right">Refunded</th></tr></thead>
                  <tbody>
                    {detail.orders.map((o) => (
                      <tr key={o.orderNumber}>
                        <td className="font-medium">{o.orderNumber}</td>
                        <td className="text-muted">{formatDate(o.createdAt)}</td>
                        <td><Badge className={STATUS_TONES[o.status]}>{ORDER_STATUS_LABELS[o.status] || o.status}</Badge></td>
                        <td><Badge className={STATUS_TONES[o.paymentStatus]}>{PAYMENT_STATUS_LABELS[o.paymentStatus] || o.paymentStatus}</Badge></td>
                        <td className="text-right">{formatMoney(o.totalCents)}</td>
                        <td className="text-right">{formatMoney(o.refundedCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="mb-1.5 font-heading font-semibold">Pet profiles</h3>
                {detail.pets.length === 0 ? <p className="text-muted">No pets added.</p> : <ul className="space-y-1">{detail.pets.map((p, i) => <li key={i}>{p.name} · {p.species}{p.breed ? ` · ${p.breed}` : ''}</li>)}</ul>}
              </div>
              <div>
                <h3 className="mb-1.5 font-heading font-semibold">Saved addresses</h3>
                {detail.addresses.length === 0 ? <p className="text-muted">No saved addresses.</p> : <ul className="space-y-1">{detail.addresses.map((a, i) => <li key={i}>{a.label}: {a.line1}, {a.city}, {a.state} {a.zip}</li>)}</ul>}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

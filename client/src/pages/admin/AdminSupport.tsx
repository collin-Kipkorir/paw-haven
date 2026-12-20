import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, MessageSquare, PackageCheck, Reply } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Field, Input, LoadingBlock, Modal, Select, Textarea, cn } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage } from '../../lib/api';
import { formatDate, formatMoney } from '../../lib/format';
import { AdminPageTitle } from './AdminLayout';

interface Ticket {
  id: number;
  ticketNumber: string;
  name: string;
  email: string;
  type: string;
  orderNumber: string | null;
  subject: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}
interface TicketDetail {
  ticketNumber: string;
  name: string;
  email: string;
  type: string;
  orderNumber: string | null;
  subject: string;
  message: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}
interface TicketMessage {
  sender: string;
  message: string;
  createdAt: string;
  userName: string | null;
}
interface ReturnRow {
  id: number;
  orderNumber: string;
  orderStatus: string;
  orderTotalCents: number;
  customerName: string;
  customerEmail: string;
  reason: string;
  status: string;
  staffNote: string | null;
  createdAt: string;
  updatedAt: string;
}

const TICKET_STATUSES = ['open', 'pending', 'resolved', 'closed'];
const RETURN_NEXT: Record<string, { value: string; label: string }[]> = {
  requested: [
    { value: 'approved', label: 'Approve' },
    { value: 'denied', label: 'Deny' },
  ],
  approved: [{ value: 'received', label: 'Mark received' }],
  received: [{ value: 'refunded', label: 'Mark refunded' }],
};

export default function AdminSupport() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isManager = user?.role === 'admin' || user?.role === 'manager';
  const [tab, setTab] = useState<'tickets' | 'returns'>('tickets');
  const [ticketFilter, setTicketFilter] = useState('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const { data: ticketData, isLoading } = useQuery({
    queryKey: ['admin-tickets', ticketFilter, appliedSearch],
    queryFn: () => api<{ tickets: Ticket[] }>(`/api/admin/tickets?status=${ticketFilter}&search=${encodeURIComponent(appliedSearch)}`),
  });
  const { data: returnData, isLoading: retLoading } = useQuery({
    queryKey: ['admin-returns'],
    queryFn: () => api<{ returns: ReturnRow[] }>('/api/admin/returns'),
  });

  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [reply, setReply] = useState({ message: '', status: '' });
  const [busy, setBusy] = useState(false);
  const [returnNote, setReturnNote] = useState<Record<number, string>>({});

  async function openTicket(ticketNumber: string) {
    setMessage(null);
    try {
      const res = await api<{ ticket: TicketDetail; messages: TicketMessage[] }>(`/api/admin/tickets/${ticketNumber}`);
      setDetail(res.ticket);
      setMessages(res.messages);
      setReply({ message: '', status: TICKET_STATUSES.includes(res.ticket.status) ? res.ticket.status : 'pending' });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await api<{ ok: boolean; emailStatus: string; emailNote: string }>(`/api/admin/tickets/${detail.ticketNumber}/reply`, { method: 'POST', body: { message: reply.message, status: reply.status } });
      await queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
      await openTicket(detail.ticketNumber);
      setMessage({ tone: 'success', text: res.emailNote || 'Reply saved.' });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function setTicketStatus(status: string) {
    if (!detail) return;
    setBusy(true);
    setMessage(null);
    try {
      await api(`/api/admin/tickets/${detail.ticketNumber}`, { method: 'PATCH', body: { status } });
      await queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
      await openTicket(detail.ticketNumber);
      setMessage({ tone: 'success', text: `Ticket status changed to ${status}.` });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function updateReturn(r: ReturnRow, status: string) {
    const note = (returnNote[r.id] || '').trim();
    if (!window.confirm(`Set return request for ${r.orderNumber} to "${status}"? The customer receives a status email when email delivery is configured.`)) return;
    setMessage(null);
    try {
      await api(`/api/admin/returns/${r.id}`, { method: 'PATCH', body: { status, staffNote: note || null } });
      setMessage({ tone: 'success', text: `Return request for ${r.orderNumber} updated to ${status}.` });
      setReturnNote({ ...returnNote, [r.id]: '' });
      await queryClient.invalidateQueries({ queryKey: ['admin-returns'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  return (
    <>
      <AdminPageTitle title="Support & Returns" description="Customer support tickets and return requests. Replies are saved in the customer's account and an email is queued. Money refunds still happen in Orders & Refunds so every refund is verified and recorded." />

      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('tickets')} className={cn('inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium', tab === 'tickets' ? 'bg-forest text-white' : 'bg-white text-charcoal/80 hover:bg-sage')}><MessageSquare className="h-4 w-4" aria-hidden="true" /> Support tickets</button>
        <button type="button" onClick={() => setTab('returns')} className={cn('inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium', tab === 'returns' ? 'bg-forest text-white' : 'bg-white text-charcoal/80 hover:bg-sage')}><PackageCheck className="h-4 w-4" aria-hidden="true" /> Returns</button>
      </div>

      {message && !detail ? <Alert tone={message.tone} className="mb-4">{message.text}</Alert> : null}

      {tab === 'tickets' ? (
        <>
          <form
            className="card mb-4 flex flex-wrap items-end gap-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              setAppliedSearch(ticketSearch.trim());
            }}
          >
            <Field label="Search tickets" htmlFor="tk-search" className="min-w-56 flex-1"><Input id="tk-search" placeholder="Ticket number, subject, name or email" value={ticketSearch} onChange={(e) => setTicketSearch(e.target.value)} /></Field>
            <Field label="Status" htmlFor="tk-filter">
              <Select id="tk-filter" value={ticketFilter} onChange={(e) => setTicketFilter(e.target.value)}>
                <option value="all">All tickets</option>
                {TICKET_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
            <Button type="submit" size="sm" variant="outline">Search</Button>
          </form>
          {isLoading ? (
            <LoadingBlock />
          ) : (ticketData?.tickets.length ?? 0) === 0 ? (
            <EmptyState title="No support tickets" description="Customer tickets from the contact page and account area appear here." />
          ) : (
            <div className="card overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Ticket</th><th>Customer</th><th>Subject</th><th>Status</th><th>Updated</th><th /></tr></thead>
                <tbody>
                  {(ticketData?.tickets || []).map((t) => (
                    <tr key={t.id}>
                      <td><p className="font-medium">{t.ticketNumber}</p><p className="text-xs text-muted">{t.type}{t.orderNumber ? ` · ${t.orderNumber}` : ''}</p></td>
                      <td><p className="text-sm">{t.name}</p><p className="text-xs text-muted">{t.email}</p></td>
                      <td className="max-w-xs text-sm">{t.subject}</td>
                      <td><Badge tone={t.status === 'open' ? 'orange' : t.status === 'pending' ? 'sage' : 'neutral'}>{t.status}</Badge></td>
                      <td className="text-xs text-muted">{formatDate(t.updatedAt, true)}</td>
                      <td className="text-right"><Button size="sm" variant="outline" onClick={() => void openTicket(t.ticketNumber)}><Eye className="h-4 w-4" aria-hidden="true" /> Open</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : retLoading ? (
        <LoadingBlock />
      ) : (returnData?.returns.length ?? 0) === 0 ? (
        <EmptyState title="No return requests" description="Customers can request a return from their account on a delivered order." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Requested</th><th>Order</th><th>Customer</th><th>Reason</th><th>Status</th><th className="min-w-64">Update</th></tr></thead>
            <tbody>
              {(returnData?.returns || []).map((r) => {
                const next = RETURN_NEXT[r.status] || [];
                return (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-xs text-muted">{formatDate(r.createdAt, true)}</td>
                    <td><p className="font-medium">{r.orderNumber}</p><p className="text-xs text-muted">Order {r.orderStatus} · {formatMoney(r.orderTotalCents)}</p></td>
                    <td className="text-xs">{r.customerName}<br />{r.customerEmail}</td>
                    <td className="max-w-xs text-xs">{r.reason}{r.staffNote ? <span className="mt-1 block text-muted">Staff note: {r.staffNote}</span> : null}</td>
                    <td><Badge tone={r.status === 'requested' ? 'orange' : r.status === 'denied' ? 'red' : ['refunded', 'received'].includes(r.status) ? 'sage' : 'neutral'}>{r.status}</Badge></td>
                    <td>
                      {!isManager ? (
                        <span className="text-xs text-muted">Manager or admin needed</span>
                      ) : next.length === 0 ? (
                        <span className="text-xs text-muted">No further action here</span>
                      ) : (
                        <div className="space-y-1.5">
                          <Input aria-label={`Note for return request on ${r.orderNumber}`} placeholder="Note to customer (optional)" value={returnNote[r.id] || ''} onChange={(e) => setReturnNote({ ...returnNote, [r.id]: e.target.value })} />
                          <div className="flex flex-wrap gap-1.5">
                            {next.map((n) => (
                              <Button key={n.value} size="sm" variant={n.value === 'denied' ? 'ghost' : 'outline'} className={n.value === 'denied' ? 'text-red-600' : ''} onClick={() => void updateReturn(r, n.value)}>{n.label}</Button>
                            ))}
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-charcoal/8 px-4 py-3 text-xs text-muted">
            Workflow: Requested → Approved or Denied. Approved → Received when the item arrives. Received → Refunded after the refund is issued in Orders &amp; Refunds (use the restock option there when the item can be sold again).
          </p>
        </div>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `${detail.ticketNumber} · ${detail.subject}` : ''} wide>
        {detail ? (
          <div className="space-y-4">
            {message ? <Alert tone={message.tone === 'success' ? 'success' : 'error'}>{message.text}</Alert> : null}
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p><span className="text-muted">From:</span> {detail.name} · {detail.email}</p>
              <p><span className="text-muted">Type:</span> {detail.type}{detail.orderNumber ? ` · Order ${detail.orderNumber}` : ''}</p>
              <p><span className="text-muted">Created:</span> {formatDate(detail.createdAt, true)}</p>
              <p><span className="text-muted">Status:</span> <Badge tone={detail.status === 'open' ? 'orange' : detail.status === 'pending' ? 'sage' : 'neutral'}>{detail.status}</Badge></p>
            </div>
            <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl bg-sage/30 p-3">
              <div className="max-w-[85%] rounded-2xl bg-white px-4 py-2.5 text-sm">
                <p className="whitespace-pre-wrap">{detail.message}</p>
                <p className="mt-1 text-[11px] text-muted">{detail.name} · {formatDate(detail.createdAt, true)}</p>
              </div>
              {messages.map((m, i) => {
                const staff = m.sender !== 'customer';
                return (
                  <div key={i} className={cn('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm', staff ? 'ml-auto bg-forest text-white' : 'bg-white')}>
                    <p className="whitespace-pre-wrap">{m.message}</p>
                    <p className={cn('mt-1 text-[11px]', staff ? 'text-white/70' : 'text-muted')}>{m.userName || (staff ? 'Staff' : detail.name)} · {formatDate(m.createdAt, true)}</p>
                  </div>
                );
              })}
            </div>
            <form onSubmit={sendReply} className="space-y-3">
              <Field label="Reply to customer" htmlFor="tk-reply"><Textarea id="tk-reply" rows={3} required value={reply.message} onChange={(e) => setReply({ ...reply, message: e.target.value })} placeholder="Write a clear, honest answer. Do not promise dates or refunds you cannot confirm." /></Field>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Ticket status after reply" htmlFor="tk-status">
                  <Select id="tk-status" value={reply.status} onChange={(e) => setReply({ ...reply, status: e.target.value })}>
                    {TICKET_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                </Field>
                <Button type="submit" loading={busy}><Reply className="h-4 w-4" aria-hidden="true" /> Save reply</Button>
                {detail.status !== 'closed' ? <Button type="button" variant="ghost" disabled={busy} onClick={() => void setTicketStatus('closed')}>Close ticket</Button> : null}
              </div>
            </form>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

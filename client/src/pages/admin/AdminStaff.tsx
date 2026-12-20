import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Field, Input, LoadingBlock, Modal, Select } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { AdminPageTitle } from './AdminLayout';

interface Employee {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean;
  emailVerified: boolean;
  createdAt?: string;
}

const ROLE_TEXT: Record<string, string> = {
  employee: 'Employee: stock receiving, fulfillment updates, support replies, catalog view.',
  manager: 'Manager: everything an employee can do, plus product edits, purchase orders, stock adjustments, promotions, refunds, customers and reports.',
  admin: 'Administrator: full access, including settings, tax rates, employees, supplier deletion and archiving products.',
};

export default function AdminStaff() {
  const { user, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'admin';
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'employee' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-employees'],
    queryFn: () => api<{ employees: Employee[] }>('/api/admin/employees'),
    enabled: isAdmin,
  });

  if (!isAdmin) {
    return (
      <>
        <AdminPageTitle title="Employees & Roles" description="Only administrators can manage staff accounts and permissions." />
        <Alert tone="warning">Your role does not include employee account management. Ask an administrator if you need changes to staff access.</Alert>
      </>
    );
  }

  async function createEmployee(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api('/api/admin/employees', { method: 'POST', body: form });
      setOpen(false);
      setForm({ name: '', email: '', password: '', role: 'employee' });
      setMessage({ tone: 'success', text: 'Staff account created.' });
      await queryClient.invalidateQueries({ queryKey: ['admin-employees'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function updateEmployee(emp: Employee, body: { role?: string; active?: boolean }) {
    setMessage(null);
    try {
      await api(`/api/admin/employees/${emp.id}`, { method: 'PATCH', body });
      setMessage({ tone: 'success', text: `${emp.name} updated.` });
      await queryClient.invalidateQueries({ queryKey: ['admin-employees'] });
      if (emp.id === user?.id) await refreshUser();
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  const employees = data?.employees ?? [];

  return (
    <>
      <AdminPageTitle title="Employees & Roles" description="Staff accounts for the counter and back office. Permissions are checked on the server for every request." action={<Button size="sm" onClick={() => { setOpen(true); setMessage(null); }}><Plus className="h-4 w-4" aria-hidden="true" /> New staff account</Button>} />
      {message ? <Alert tone={message.tone} className="mb-4">{message.text}</Alert> : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {Object.entries(ROLE_TEXT).map(([role, text]) => (
          <div key={role} className="card p-4 text-xs">
            <p className="flex items-center gap-1.5 font-heading text-sm font-semibold capitalize"><ShieldCheck className="h-4 w-4 text-forest" aria-hidden="true" /> {role}</p>
            <p className="mt-1.5 text-muted">{text}</p>
          </div>
        ))}
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : employees.length === 0 ? (
        <EmptyState title="No staff accounts" description="Create the first employee account." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Staff member</th><th>Role</th><th>Status</th><th>Created</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {employees.map((emp) => {
                const self = emp.id === user?.id;
                return (
                  <tr key={emp.id}>
                    <td><p className="font-medium">{emp.name} {self ? <Badge tone="neutral">You</Badge> : null}</p><p className="text-xs text-muted">{emp.email}</p></td>
                    <td>
                      <Select aria-label={`Role for ${emp.name}`} className="w-36 text-sm" value={emp.role} disabled={self} onChange={(e) => void updateEmployee(emp, { role: e.target.value })}>
                        <option value="employee">Employee</option>
                        <option value="manager">Manager</option>
                        <option value="admin">Admin</option>
                      </Select>
                    </td>
                    <td><Badge tone={emp.active ? 'sage' : 'red'}>{emp.active ? 'Active' : 'Deactivated'}</Badge></td>
                    <td className="text-muted">{emp.createdAt ? formatDate(emp.createdAt) : '—'}</td>
                    <td className="text-right">
                      <Button size="sm" variant={emp.active ? 'ghost' : 'outline'} className={emp.active ? 'text-red-600' : ''} disabled={self} onClick={() => { if (window.confirm(`${emp.active ? 'Deactivate' : 'Reactivate'} ${emp.name}?`)) void updateEmployee(emp, { active: !emp.active }); }}>
                        {emp.active ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="New staff account">
        <form onSubmit={createEmployee} className="space-y-4">
          <Field label="Full name" htmlFor="emp-name"><Input id="emp-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Work email" htmlFor="emp-email"><Input id="emp-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Initial password" htmlFor="emp-password" hint="At least 8 characters with a letter and a number. Share it securely and ask the person to reset it later.">
            <Input id="emp-password" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label="Role" htmlFor="emp-role">
            <Select id="emp-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="employee">Employee</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </Select>
          </Field>
          <p className="rounded-xl bg-sage/60 p-3 text-xs text-charcoal/75">{ROLE_TEXT[form.role]}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Create account</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

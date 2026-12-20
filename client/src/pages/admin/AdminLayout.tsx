import { NavLink, Outlet, Link } from 'react-router-dom';
import { BarChart3, Boxes, LayoutDashboard, MessageSquare, Package, Percent, Settings, ShoppingCart, Users, UserCog, Warehouse, ExternalLink, ShieldAlert } from 'lucide-react';
import { Seo } from '../../components/Seo';
import { useAuth } from '../../context/AuthContext';
import { buttonClass, cn } from '../../components/ui';

const NAV = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['employee', 'manager', 'admin'] },
  { to: '/admin/products', label: 'Products', icon: Package, roles: ['employee', 'manager', 'admin'] },
  { to: '/admin/inventory', label: 'Inventory & Purchasing', icon: Warehouse, roles: ['employee', 'manager', 'admin'] },
  { to: '/admin/orders', label: 'Orders & Refunds', icon: ShoppingCart, roles: ['employee', 'manager', 'admin'] },
  { to: '/admin/customers', label: 'Customers', icon: Users, roles: ['manager', 'admin'] },
  { to: '/admin/promotions', label: 'Promotions', icon: Percent, roles: ['employee', 'manager', 'admin'] },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3, roles: ['manager', 'admin'] },
  { to: '/admin/support', label: 'Support & Returns', icon: MessageSquare, roles: ['employee', 'manager', 'admin'] },
  { to: '/admin/employees', label: 'Employees & Roles', icon: UserCog, roles: ['admin'] },
  { to: '/admin/settings', label: 'Settings', icon: Settings, roles: ['admin'] },
];

export default function AdminLayout() {
  const { user } = useAuth();
  if (!user) return null;
  const items = NAV.filter((n) => n.roles.includes(user.role));

  return (
    <>
      <Seo title="Admin" noindex />
      <div className="min-h-[80vh] bg-cream">
        <div className="container-x py-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-orange-dark">Business management</p>
              <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight">Admin dashboard</h1>
              <p className="mt-1 text-sm text-muted">
                Signed in as {user.name} · <span className="font-medium capitalize text-charcoal">{user.role}</span>. Permissions are enforced by the server, not just this menu.
              </p>
            </div>
            <div className="flex gap-2">
              <Link to="/" className={buttonClass('ghost', 'sm')}>View shop <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></Link>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[230px_1fr]">
            <nav className="h-fit rounded-2xl border border-charcoal/8 bg-white p-2 lg:sticky lg:top-28" aria-label="Admin sections">
              {items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) => cn('flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors', isActive ? 'bg-forest text-white' : 'text-charcoal/80 hover:bg-sage')}
                >
                  <n.icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {n.label}
                </NavLink>
              ))}
              {user.role === 'employee' ? (
                <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-sage/60 p-3 text-xs text-charcoal/75">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" aria-hidden="true" />
                  Employee role: stock receiving, order fulfillment and support replies. Product edits, refunds, reports and settings need a manager or administrator.
                </p>
              ) : null}
            </nav>
            <div className="min-w-0">
              <Outlet />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function AdminPageTitle({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 font-heading text-xl font-semibold text-charcoal"><Boxes className="h-5 w-5 text-forest" aria-hidden="true" /> {title}</h2>
        {description ? <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

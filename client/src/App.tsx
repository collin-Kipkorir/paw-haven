import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { Layout } from './components/Layout';
import { LoadingBlock, buttonClass } from './components/ui';
import { Seo } from './components/Seo';
import { useAuth } from './context/AuthContext';
import type { AuthUser } from './lib/types';
import Home from './pages/Home';
import Shop from './pages/Shop';
import Product from './pages/Product';
import CartPage from './pages/CartPage';
import Checkout from './pages/Checkout';
import OrderPage from './pages/OrderPage';
import Wishlist from './pages/Wishlist';
import Account from './pages/Account';
import { LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from './pages/AuthPages';
import { AboutPage, ContactPage, FaqPage, ShippingPage, ReturnsPage, PrivacyPage, TermsPage, CookiePreferencesPage, SupportTicketPage } from './pages/ContentPages';
import AdminLayout from './pages/admin/AdminLayout';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminProducts from './pages/admin/AdminProducts';
import AdminInventory from './pages/admin/AdminInventory';
import AdminOrders from './pages/admin/AdminOrders';
import AdminCustomers from './pages/admin/AdminCustomers';
import AdminPromotions from './pages/admin/AdminPromotions';
import AdminReports from './pages/admin/AdminReports';
import AdminSupport from './pages/admin/AdminSupport';
import AdminStaff from './pages/admin/AdminStaff';
import AdminSettings from './pages/admin/AdminSettings';
import { Link } from 'react-router-dom';

type Role = AuthUser['role'];

function RequireAuth({ roles }: { roles?: Role[] }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="container-x py-16"><LoadingBlock label="Checking your session..." /></div>;
  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="container-x py-20 text-center">
        <Seo title="Access denied" noindex />
        <ShieldAlert className="mx-auto h-10 w-10 text-orange-dark" aria-hidden="true" />
        <h1 className="mt-4 font-heading text-2xl font-semibold">You do not have access to this page</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">This area needs a staff role. Your account is signed in, but the requested page is for employees, managers or administrators.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/" className={buttonClass('primary', 'md')}>Back to the shop</Link>
          <Link to="/account" className={buttonClass('outline', 'md')}>Your account</Link>
        </div>
      </div>
    );
  }
  return <Outlet />;
}

function NotFound() {
  return (
    <div className="container-x py-24 text-center">
      <Seo title="Page not found" noindex />
      <p className="font-heading text-6xl font-semibold text-forest">404</p>
      <h1 className="mt-3 font-heading text-2xl font-semibold">We could not find that page</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">The link may be old, or the product may no longer be sold. Try the shop or search again.</p>
      <div className="mt-6 flex justify-center gap-2">
        <Link to="/" className={buttonClass('primary', 'md')}>Go to the home page</Link>
        <Link to="/shop" className={buttonClass('outline', 'md')}>Browse the shop</Link>
      </div>
    </div>
  );
}

const STAFF: Role[] = ['employee', 'manager', 'admin'];
const MANAGERS: Role[] = ['manager', 'admin'];

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="shop" element={<Shop />} />
        <Route path="category/:slug" element={<Shop />} />
        <Route path="dogs" element={<Navigate to="/category/dogs" replace />} />
        <Route path="cats" element={<Navigate to="/category/cats" replace />} />
        <Route path="birds" element={<Navigate to="/category/birds" replace />} />
        <Route path="fish" element={<Navigate to="/category/fish" replace />} />
        <Route path="small-pets" element={<Navigate to="/category/small-pets" replace />} />
        <Route path="pet-food" element={<Navigate to="/category/pet-food" replace />} />
        <Route path="toys-accessories" element={<Navigate to="/category/toys-accessories" replace />} />
        <Route path="grooming-hygiene" element={<Navigate to="/category/grooming-hygiene" replace />} />
        <Route path="health-wellness" element={<Navigate to="/category/health-wellness" replace />} />
        <Route path="product/:slug" element={<Product />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="checkout" element={<Checkout />} />
        <Route path="order" element={<OrderPage />} />
        <Route path="order/:orderNumber" element={<OrderPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="support/:ticketNumber" element={<SupportTicketPage />} />
        <Route path="faq" element={<FaqPage />} />
        <Route path="shipping" element={<ShippingPage />} />
        <Route path="returns" element={<ReturnsPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="cookies" element={<CookiePreferencesPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="wishlist" element={<Wishlist />} />

        <Route element={<RequireAuth />}>
          <Route path="account" element={<Account />} />
        </Route>

        <Route element={<RequireAuth roles={STAFF} />}>
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="inventory" element={<AdminInventory />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="promotions" element={<AdminPromotions />} />
            <Route path="support" element={<AdminSupport />} />
            <Route element={<RequireAuth roles={MANAGERS} />}>
              <Route path="customers" element={<AdminCustomers />} />
              <Route path="reports" element={<AdminReports />} />
            </Route>
            <Route element={<RequireAuth roles={['admin']} />}>
              <Route path="employees" element={<AdminStaff />} />
              <Route path="settings" element={<AdminSettings />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

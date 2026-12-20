import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Heart, LogOut, Megaphone, Menu, PawPrint, Search, ShoppingCart, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import type { PublicSettings } from '../lib/types';
import { cn } from './ui';

const SPECIES_LINKS = [
  { to: '/category/dogs', label: 'Dogs' },
  { to: '/category/cats', label: 'Cats' },
  { to: '/category/birds', label: 'Birds' },
  { to: '/category/fish', label: 'Fish & Aquatic Pets' },
  { to: '/category/small-pets', label: 'Small Pets' },
];

const CATEGORY_LINKS = [
  { to: '/category/pet-food', label: 'Pet Food' },
  { to: '/category/toys-accessories', label: 'Toys & Accessories' },
  { to: '/category/grooming-hygiene', label: 'Grooming & Hygiene' },
  { to: '/category/health-wellness', label: 'Health & Wellness' },
];

export function Header({ settings }: { settings?: PublicSettings }) {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'pet' | 'cat' | 'account' | null>(null);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setOpenMenu(null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpenMenu(null);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop');
    setMobileOpen(false);
  }

  async function handleLogout() {
    await logout();
    setOpenMenu(null);
    navigate('/');
  }

  const isStaff = !!user && user.role !== 'customer';
  const announcement = settings?.announcement?.displayText;

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn('rounded-full px-3 py-2 text-sm font-medium transition-colors hover:bg-sage/70', isActive ? 'text-forest' : 'text-charcoal/80');

  return (
    <header className="sticky top-0 z-40">
      {announcement ? (
        <div className="bg-forest text-cream">
          <div className="container-x flex items-center justify-center gap-2 py-2 text-center text-xs font-medium sm:text-sm">
            <Megaphone className="h-4 w-4 shrink-0 text-orange" aria-hidden="true" />
            <span>{announcement}</span>
          </div>
        </div>
      ) : null}
      <div className="border-b border-charcoal/8 bg-cream/95 backdrop-blur">
        <div className="container-x flex h-16 items-center justify-between gap-3 lg:h-[72px]" ref={navRef}>
          <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="Paw Haven Pet Store home">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest text-cream">
              <PawPrint className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block font-heading text-lg font-semibold tracking-tight text-forest">Paw Haven</span>
              <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-charcoal/60">Pet Store</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Main navigation">
            <NavLink to="/shop" className={linkClass} end>
              Shop All
            </NavLink>
            <div className="relative">
              <button
                type="button"
                className="flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-charcoal/80 hover:bg-sage/70"
                aria-expanded={openMenu === 'pet'}
                onClick={() => setOpenMenu(openMenu === 'pet' ? null : 'pet')}
              >
                Shop by Pet <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              {openMenu === 'pet' ? (
                <div className="absolute left-0 top-full mt-2 w-56 rounded-2xl border border-charcoal/8 bg-white p-2 shadow-lg">
                  {SPECIES_LINKS.map((l) => (
                    <Link key={l.to} to={l.to} className="block rounded-xl px-3 py-2 text-sm hover:bg-sage">
                      {l.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="relative">
              <button
                type="button"
                className="flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-charcoal/80 hover:bg-sage/70"
                aria-expanded={openMenu === 'cat'}
                onClick={() => setOpenMenu(openMenu === 'cat' ? null : 'cat')}
              >
                Shop by Category <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              {openMenu === 'cat' ? (
                <div className="absolute left-0 top-full mt-2 w-60 rounded-2xl border border-charcoal/8 bg-white p-2 shadow-lg">
                  {CATEGORY_LINKS.map((l) => (
                    <Link key={l.to} to={l.to} className="block rounded-xl px-3 py-2 text-sm hover:bg-sage">
                      {l.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
            <NavLink to="/about" className={linkClass}>
              About
            </NavLink>
            <NavLink to="/contact" className={linkClass}>
              Contact
            </NavLink>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <form onSubmit={submitSearch} className="relative hidden xl:block" role="search">
              <label htmlFor="header-search" className="sr-only">
                Search products
              </label>
              <input
                id="header-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products"
                className="w-48 rounded-full border border-charcoal/12 bg-white py-2 pl-4 pr-10 text-sm placeholder:text-charcoal/40 focus:border-forest focus:outline-none"
              />
              <button type="submit" aria-label="Search" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-forest p-1.5 text-white hover:bg-forest-dark">
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>

            <Link to="/wishlist" aria-label="Wishlist" className="hidden rounded-full p-2 text-charcoal/80 hover:bg-sage sm:inline-flex">
              <Heart className="h-5 w-5" aria-hidden="true" />
            </Link>

            <div className="relative hidden sm:block">
              <button
                type="button"
                aria-label="Account menu"
                aria-expanded={openMenu === 'account'}
                className="flex items-center gap-1 rounded-full p-2 text-charcoal/80 hover:bg-sage"
                onClick={() => setOpenMenu(openMenu === 'account' ? null : 'account')}
              >
                <User className="h-5 w-5" aria-hidden="true" />
                {user ? <span className="hidden max-w-24 truncate text-sm font-medium lg:inline">{user.name.split(' ')[0]}</span> : null}
              </button>
              {openMenu === 'account' ? (
                <div className="absolute right-0 top-full mt-2 w-60 rounded-2xl border border-charcoal/8 bg-white p-2 shadow-lg">
                  {user ? (
                    <>
                      <div className="px-3 py-2 text-xs text-muted">
                        Signed in as
                        <div className="truncate text-sm font-medium text-charcoal">{user.email}</div>
                      </div>
                      <Link to="/account" className="block rounded-xl px-3 py-2 text-sm hover:bg-sage">
                        Customer Dashboard
                      </Link>
                      <Link to="/account?tab=orders" className="block rounded-xl px-3 py-2 text-sm hover:bg-sage">
                        My Orders &amp; Tracking
                      </Link>
                      <Link to="/wishlist" className="block rounded-xl px-3 py-2 text-sm hover:bg-sage">
                        Wishlist
                      </Link>
                      {isStaff ? (
                        <>
                          <div className="my-1 border-t border-charcoal/8" />
                          <Link to="/admin" className="block rounded-xl px-3 py-2 text-sm font-medium text-forest hover:bg-sage">
                            Admin Dashboard
                          </Link>
                        </>
                      ) : null}
                      <div className="my-1 border-t border-charcoal/8" />
                      <button type="button" onClick={handleLogout} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-sage">
                        <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                      </button>
                    </>
                  ) : (
                    <>
                      <Link to="/login" className="block rounded-xl px-3 py-2 text-sm font-medium hover:bg-sage">
                        Sign in
                      </Link>
                      <Link to="/register" className="block rounded-xl px-3 py-2 text-sm hover:bg-sage">
                        Create account
                      </Link>
                      <Link to="/order" className="block rounded-xl px-3 py-2 text-sm hover:bg-sage">
                        Track an order
                      </Link>
                    </>
                  )}
                </div>
              ) : null}
            </div>

            <Link to="/cart" aria-label={`Cart, ${count} item${count === 1 ? '' : 's'}`} className="relative rounded-full p-2 text-charcoal/80 hover:bg-sage">
              <ShoppingCart className="h-5 w-5" aria-hidden="true" />
              {count > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-orange px-1 text-[11px] font-bold text-charcoal">{count}</span>
              ) : null}
            </Link>

            <button type="button" className="rounded-full p-2 text-charcoal/80 hover:bg-sage lg:hidden" aria-label={mobileOpen ? 'Close menu' : 'Open menu'} aria-expanded={mobileOpen} onClick={() => setMobileOpen(!mobileOpen)}>
              {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {mobileOpen ? (
          <div className="border-t border-charcoal/8 bg-cream lg:hidden">
            <div className="container-x space-y-4 py-4">
              <form onSubmit={submitSearch} className="relative" role="search">
                <label htmlFor="mobile-search" className="sr-only">
                  Search products
                </label>
                <input
                  id="mobile-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search products"
                  className="w-full rounded-full border border-charcoal/12 bg-white py-2.5 pl-4 pr-12 text-sm focus:border-forest focus:outline-none"
                />
                <button type="submit" aria-label="Search" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-forest p-2 text-white">
                  <Search className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
              <div className="grid grid-cols-2 gap-1 text-sm">
                <Link to="/shop" className="rounded-xl px-3 py-2 font-medium hover:bg-sage">
                  Shop All Products
                </Link>
                {SPECIES_LINKS.map((l) => (
                  <Link key={l.to} to={l.to} className="rounded-xl px-3 py-2 hover:bg-sage">
                    {l.label}
                  </Link>
                ))}
                {CATEGORY_LINKS.map((l) => (
                  <Link key={l.to} to={l.to} className="rounded-xl px-3 py-2 hover:bg-sage">
                    {l.label}
                  </Link>
                ))}
                <Link to="/about" className="rounded-xl px-3 py-2 hover:bg-sage">
                  About Us
                </Link>
                <Link to="/contact" className="rounded-xl px-3 py-2 hover:bg-sage">
                  Contact Us
                </Link>
                <Link to="/faq" className="rounded-xl px-3 py-2 hover:bg-sage">
                  FAQ
                </Link>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-charcoal/8 pt-3 text-sm">
                {user ? (
                  <>
                    <Link to="/account" className="rounded-full bg-white px-4 py-2 font-medium text-forest">
                      My Account
                    </Link>
                    {isStaff ? (
                      <>
                        <Link to="/admin" className="rounded-full bg-forest px-4 py-2 font-medium text-white">
                          Admin
                        </Link>
                      </>
                    ) : null}
                    <button type="button" onClick={handleLogout} className="rounded-full bg-white px-4 py-2 text-charcoal">
                      Sign out
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="rounded-full bg-forest px-4 py-2 font-medium text-white">
                      Sign in
                    </Link>
                    <Link to="/register" className="rounded-full bg-white px-4 py-2 font-medium text-forest">
                      Create account
                    </Link>
                    <Link to="/order" className="rounded-full bg-white px-4 py-2 text-charcoal">
                      Track order
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </header>
  );
}

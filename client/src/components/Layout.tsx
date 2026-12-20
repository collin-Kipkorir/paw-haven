import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { HomeData } from '../lib/types';
import { Footer } from './Footer';
import { Header } from './Header';

export function Layout() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // Shared site data (settings, catalog previews). Home and header/footer reuse this query cache.
  const { data } = useQuery({ queryKey: ['home'], queryFn: () => api<HomeData>('/api/home'), staleTime: 60_000 });

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-forest focus:px-4 focus:py-2 focus:text-white">
        Skip to main content
      </a>
      <Header settings={data?.settings} />
      <main id="main-content" className="flex-1">
        <Outlet />
      </main>
      <Footer settings={data?.settings} />
    </div>
  );
}

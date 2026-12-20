import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, getCartId, resetGuestCartId, setCartId } from '../lib/api';
import type { CartView } from '../lib/types';
import { useAuth } from './AuthContext';

interface CartContextValue {
  cart: CartView | null;
  loading: boolean;
  count: number;
  refresh: () => Promise<void>;
  add: (productId: number, quantity?: number) => Promise<void>;
  setQuantity: (productId: number, quantity: number) => Promise<void>;
  remove: (productId: number) => Promise<void>;
  clear: () => Promise<void>;
  applyDiscount: (code: string | null) => Promise<{ message?: string }>;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const mergedForUser = useRef<number | null>(null);
  const previousUser = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ cartId: string | null; cart: CartView }>('/api/cart', { headers: { 'x-cart-id': getCartId() }, auth: false });
      if (res.cartId) setCartId(res.cartId);
      setCart(res.cart);
    } catch {
      setCart(null);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      if (previousUser.current !== null && !user) {
        // Signing out starts a fresh guest cart so the account cart stays private to the account.
        resetGuestCartId();
      }
      previousUser.current = user ? user.id : null;
      if (user) {
        try {
          // Move any guest cart into the signed-in account once per session.
          if (mergedForUser.current !== user.id) {
            const merged = await api<{ cartId: string; cart: CartView }>('/api/cart/merge', { method: 'POST', body: { cartId: getCartId() } });
            if (cancelled) return;
            setCartId(merged.cartId);
            mergedForUser.current = user.id;
            setCart(merged.cart);
            setLoading(false);
            return;
          }
        } catch {
          /* fall back to a normal refresh */
        }
      } else {
        mergedForUser.current = null;
      }
      if (!cancelled) {
        await refresh();
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, authLoading, refresh]);

  const add = useCallback(async (productId: number, quantity = 1) => {
    const res = await api<{ cartId: string; cart: CartView }>('/api/cart/items', { method: 'POST', body: { productId, quantity }, headers: { 'x-cart-id': getCartId() } });
    setCartId(res.cartId);
    setCart(res.cart);
  }, []);

  const setQuantity = useCallback(async (productId: number, quantity: number) => {
    const res = await api<{ cart: CartView }>(`/api/cart/items/${productId}`, { method: 'PATCH', body: { quantity }, headers: { 'x-cart-id': getCartId() } });
    setCart(res.cart);
  }, []);

  const remove = useCallback(async (productId: number) => {
    const res = await api<{ cart: CartView }>(`/api/cart/items/${productId}`, { method: 'DELETE', headers: { 'x-cart-id': getCartId() } });
    setCart(res.cart);
  }, []);

  const clear = useCallback(async () => {
    const res = await api<{ cart: CartView }>('/api/cart', { method: 'DELETE', headers: { 'x-cart-id': getCartId() } });
    setCart(res.cart);
  }, []);

  const applyDiscount = useCallback(async (code: string | null) => {
    const res = await api<{ cart: CartView; message?: string }>('/api/cart/discount', { method: 'POST', body: { code }, headers: { 'x-cart-id': getCartId() } });
    setCart(res.cart);
    return { message: res.message };
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      loading,
      count: cart?.itemCount ?? 0,
      refresh,
      add,
      setQuantity,
      remove,
      clear,
      applyDiscount,
    }),
    [cart, loading, refresh, add, setQuantity, remove, clear, applyDiscount],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { cartService } from '../services/cartService';
import { useAuth } from './AuthContext';

export const EMPTY_CART = {
  items: [],
  item_count: 0,
  subtotal: 0,
  savings: 0,
  delivery_fee: 0,
  total: 0,
  free_delivery_threshold: 100,
};

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [cart, setCart] = useState(EMPTY_CART);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!userId) {
      setCart(EMPTY_CART);
      return EMPTY_CART;
    }
    const data = await cartService.getCart();
    setCart(data);
    return data;
  }, [userId]);

  // Load the saved server-side cart when the customer logs in; clear local state on logout.
  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setCart(EMPTY_CART);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    cartService
      .getCart()
      .then((data) => {
        if (!cancelled) setCart(data);
      })
      .catch(() => {
        if (!cancelled) setCart(EMPTY_CART);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const addItem = useCallback(async (productId, quantity = 1) => {
    const data = await cartService.addItem(productId, quantity);
    setCart(data);
    return data;
  }, []);

  const updateItem = useCallback(async (itemId, quantity) => {
    const data = await cartService.updateItem(itemId, quantity);
    setCart(data);
    return data;
  }, []);

  const removeItem = useCallback(async (itemId) => {
    const data = await cartService.removeItem(itemId);
    setCart(data);
    return data;
  }, []);

  const clearCart = useCallback(async () => {
    const data = await cartService.clearCart();
    setCart(data);
    return data;
  }, []);

  const resetCart = useCallback(() => setCart(EMPTY_CART), []);

  const value = useMemo(
    () => ({
      cart,
      items: cart.items,
      count: cart.item_count,
      loading,
      addItem,
      updateItem,
      removeItem,
      clearCart,
      refreshCart,
      resetCart,
    }),
    [cart, loading, addItem, updateItem, removeItem, clearCart, refreshCart, resetCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
}

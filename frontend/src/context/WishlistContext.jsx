import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { wishlistService } from '../services/wishlistService';
import { useAuth } from './AuthContext';

const WishlistContext = createContext(null);

export function WishlistProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [wishlist, setWishlist] = useState({ items: [], count: 0 });
  const [loading, setLoading] = useState(false);

  const refreshWishlist = useCallback(async () => {
    if (!userId) {
      setWishlist({ items: [], count: 0 });
      return { items: [], count: 0 };
    }
    const data = await wishlistService.getWishlist();
    setWishlist(data);
    return data;
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setWishlist({ items: [], count: 0 });
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    wishlistService
      .getWishlist()
      .then((data) => {
        if (!cancelled) setWishlist(data);
      })
      .catch(() => {
        if (!cancelled) setWishlist({ items: [], count: 0 });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const addToWishlist = useCallback(async (productId) => {
    const data = await wishlistService.add(productId);
    setWishlist(data);
    return data;
  }, []);

  const removeFromWishlist = useCallback(async (productId) => {
    const data = await wishlistService.remove(productId);
    setWishlist(data);
    return data;
  }, []);

  const isWishlisted = useCallback(
    (productId) => wishlist.items.some((item) => item.product.id === productId),
    [wishlist.items],
  );

  const value = useMemo(
    () => ({
      items: wishlist.items,
      count: wishlist.count,
      loading,
      addToWishlist,
      removeFromWishlist,
      isWishlisted,
      refreshWishlist,
    }),
    [wishlist, loading, addToWishlist, removeFromWishlist, isWishlisted, refreshWishlist],
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) throw new Error('useWishlist must be used inside WishlistProvider');
  return context;
}

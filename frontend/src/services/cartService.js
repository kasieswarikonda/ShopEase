import api from './api';

export const cartService = {
  getCart: () => api.get('/cart').then((res) => res.data),
  addItem: (productId, quantity = 1) =>
    api.post('/cart/items', { product_id: productId, quantity }).then((res) => res.data),
  updateItem: (itemId, quantity) =>
    api.put(`/cart/items/${itemId}`, { quantity }).then((res) => res.data),
  removeItem: (itemId) => api.delete(`/cart/items/${itemId}`).then((res) => res.data),
  clearCart: () => api.delete('/cart').then((res) => res.data),
};

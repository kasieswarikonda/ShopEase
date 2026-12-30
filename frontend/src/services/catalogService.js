import api from './api';

export const catalogService = {
  getProducts: (params = {}) => api.get('/products', { params }).then((res) => res.data),
  getProduct: (id) => api.get(`/products/${id}`).then((res) => res.data),
  getRelated: (id, limit = 4) =>
    api.get(`/products/${id}/related`, { params: { limit } }).then((res) => res.data),
  getCategories: () => api.get('/categories').then((res) => res.data),
  getReviews: (productId) => api.get(`/products/${productId}/reviews`).then((res) => res.data),
  createReview: (productId, payload) =>
    api.post(`/products/${productId}/reviews`, payload).then((res) => res.data),
  updateReview: (reviewId, payload) =>
    api.put(`/reviews/${reviewId}`, payload).then((res) => res.data),
  deleteReview: (reviewId) => api.delete(`/reviews/${reviewId}`).then((res) => res.data),
  getConfig: () => api.get('/config').then((res) => res.data),
  subscribeNewsletter: (email) =>
    api.post('/newsletter/subscribe', { email }).then((res) => res.data),
};

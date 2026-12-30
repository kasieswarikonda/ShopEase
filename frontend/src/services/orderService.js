import api from './api';

export const orderService = {
  getSummary: (couponCode) =>
    api
      .get('/checkout/summary', { params: couponCode ? { coupon_code: couponCode } : {} })
      .then((res) => res.data),
  applyCoupon: (couponCode) =>
    api.post('/checkout/apply-coupon', { coupon_code: couponCode }).then((res) => res.data),
  placeOrder: (payload) => api.post('/checkout/place-order', payload).then((res) => res.data),
  verifyPayment: (sessionId) =>
    api.post('/checkout/verify-payment', null, { params: { session_id: sessionId } }).then((res) => res.data),
  listMyOrders: (params = {}) => api.get('/orders', { params }).then((res) => res.data),
  getOrder: (id) => api.get(`/orders/${id}`).then((res) => res.data),
  trackOrder: (id) => api.get(`/orders/${id}/track`).then((res) => res.data),
  cancelOrder: (id, reason) =>
    api.post(`/orders/${id}/cancel`, reason ? { reason } : {}).then((res) => res.data),
};

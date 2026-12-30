import api from './api';

export const adminService = {
  // Dashboard and reports
  getDashboard: () => api.get('/admin/dashboard').then((res) => res.data),
  getAnalytics: () => api.get('/admin/analytics').then((res) => res.data),

  // Products
  createProduct: (payload) => api.post('/products', payload).then((res) => res.data),
  updateProduct: (id, payload) => api.put(`/products/${id}`, payload).then((res) => res.data),
  deleteProduct: (id) => api.delete(`/products/${id}`).then((res) => res.data),

  // Categories
  createCategory: (payload) => api.post('/categories', payload).then((res) => res.data),
  updateCategory: (id, payload) => api.put(`/categories/${id}`, payload).then((res) => res.data),
  deleteCategory: (id) => api.delete(`/categories/${id}`).then((res) => res.data),

  // Orders
  getOrders: (params = {}) => api.get('/admin/orders', { params }).then((res) => res.data),
  getOrder: (id) => api.get(`/admin/orders/${id}`).then((res) => res.data),
  updateOrderStatus: (id, payload) =>
    api.patch(`/admin/orders/${id}/status`, payload).then((res) => res.data),

  // Customers
  getCustomers: (params = {}) => api.get('/admin/customers', { params }).then((res) => res.data),
  getCustomer: (id) => api.get(`/admin/customers/${id}`).then((res) => res.data),
  setCustomerStatus: (id, isActive) =>
    api.patch(`/admin/customers/${id}/status`, { is_active: isActive }).then((res) => res.data),

  // Inventory
  getInventory: (params = {}) => api.get('/admin/inventory', { params }).then((res) => res.data),
  updateStock: (productId, stock) =>
    api.patch(`/admin/inventory/${productId}`, { stock }).then((res) => res.data),

  // Coupons
  getCoupons: () => api.get('/admin/coupons').then((res) => res.data),
  createCoupon: (payload) => api.post('/admin/coupons', payload).then((res) => res.data),
  updateCoupon: (id, payload) => api.put(`/admin/coupons/${id}`, payload).then((res) => res.data),
  deleteCoupon: (id) => api.delete(`/admin/coupons/${id}`).then((res) => res.data),

  // Image upload (product or category)
  uploadImage: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api
      .post('/admin/uploads/product-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((res) => res.data);
  },
};

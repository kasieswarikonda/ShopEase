import api from './api';

export const notificationService = {
  list: (limit = 50) => api.get('/notifications', { params: { limit } }).then((res) => res.data),
  markRead: (id) => api.patch(`/notifications/${id}/read`).then((res) => res.data),
  markAllRead: () => api.post('/notifications/read-all').then((res) => res.data),
};

export function notifyNotificationChange() {
  window.dispatchEvent(new CustomEvent('shopease:notifications-updated'));
}

import axios from 'axios';

export const TOKEN_KEY = 'shopease_token';
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
export const API_ORIGIN = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    const isAuthAttempt =
      url.includes('/auth/login') ||
      url.includes('/auth/register') ||
      url.includes('/auth/forgot-password') ||
      url.includes('/auth/reset-password');
    if (status === 401 && localStorage.getItem(TOKEN_KEY) && !isAuthAttempt) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new CustomEvent('shopease:unauthorized'));
    }
    return Promise.reject(error);
  },
);

/** Turn a backend image path such as /static/products/x.webp into a usable URL. */
export function resolveImageUrl(url) {
  if (!url) return '';
  if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:')) return url;
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${API_ORIGIN}${path}`;
}

/** Extract a clean, human-readable message from an Axios error. */
export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  const detail = error.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => String(item?.msg || '').replace(/^Value error,\s*/i, ''))
      .filter(Boolean);
    if (messages.length) return messages.join(' ');
  }
  if (error.code === 'ECONNABORTED') return 'The request took too long. Please try again.';
  if (!error.response) {
    return 'Cannot reach the ShopEase server. Make sure the backend is running, then try again.';
  }
  if (error.response.status >= 500) return 'The server had a problem. Please try again in a moment.';
  return fallback;
}

export default api;

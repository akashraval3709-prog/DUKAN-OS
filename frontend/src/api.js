import { translateErrorMessage } from './utils/friendlyError';

const BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const REQUEST_TIMEOUT_MS = 45000;
export const AUTH_TOKEN_KEY = 'dukanos_owner_token_v1';

let _memToken = null;

function getNativeSecureStorage() {
  if (typeof window === 'undefined') return null;
  if (!window.Capacitor?.isNativePlatform?.()) return null;
  return window.Capacitor?.Plugins?.SecureStorage || null;
}

export async function hydrateNativeAuthToken() {
  const sec = getNativeSecureStorage();
  if (!sec?.getToken) return getAuthToken();
  try {
    const res = await sec.getToken();
    const nativeTok = String(res?.value || '').trim();
    if (nativeTok) {
      _memToken = nativeTok;
      try {
        localStorage.removeItem(AUTH_TOKEN_KEY);
      } catch {
        // ignore
      }
      return nativeTok;
    }
    // Migrate one-time legacy localStorage token into Android Keystore SecureStorage
    const legacy = localStorage.getItem(AUTH_TOKEN_KEY) || '';
    if (legacy) {
      _memToken = legacy;
      await sec.setToken({ value: legacy });
      localStorage.removeItem(AUTH_TOKEN_KEY);
      return legacy;
    }
  } catch {
    // ignore native bridge issues and fall back cleanly
  }
  return getAuthToken();
}

export function getAuthToken() {
  if (_memToken !== null) return _memToken;
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  const clean = String(token || '');
  _memToken = clean;
  const sec = getNativeSecureStorage();
  if (sec?.setToken) {
    Promise.resolve(clean ? sec.setToken({ value: clean }) : sec.clearToken?.()).catch(() => {});
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    } catch {
      // ignore
    }
    return;
  }
  try {
    if (clean) localStorage.setItem(AUTH_TOKEN_KEY, clean);
    else localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

async function request(path, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const method = String(options.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const token = getAuthToken();

    let res;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        signal: controller.signal,
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.headers || {}),
        },
      });
    } catch (err) {
      clearTimeout(timeoutId);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      throw new Error(translateErrorMessage(err?.name === 'AbortError' ? 'timeout' : err?.message || 'failed to fetch', 0));
    } finally {
      clearTimeout(timeoutId);
    }

    if ((res.status === 502 || res.status === 503) && attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 600));
      continue;
    }

    if (!res.ok) {
      if (
        res.status === 401 &&
        !path.startsWith('/api/auth/login') &&
        !path.startsWith('/api/auth/change-password') &&
        !path.startsWith('/api/shop/demo-reset')
      ) {
        setAuthToken('');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('dukanos:unauthorized'));
        }
      }
      let rawDetail = '';
      try {
        const data = await res.json();
        if (typeof data?.detail === 'string') {
          rawDetail = data.detail;
        } else if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
          rawDetail = String(data.detail[0].msg);
        }
      } catch {
        // ignore non-JSON error body
      }
      const friendly = new Error(translateErrorMessage(rawDetail, res.status));
      friendly.status = res.status;
      throw friendly;
    }
    return res.json();
  }
}

export const api = {
  getAuthStatus: () => request('/api/auth/status'),
  setupAuth: (body) => request('/api/auth/setup', { method: 'POST', body: JSON.stringify(body) }),
  loginAuth: (body) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logoutAuth: async () => {
    try {
      return await request('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken('');
    }
  },
  refreshAuth: () => request('/api/auth/refresh', { method: 'POST' }),
  changePassword: (body) => request('/api/auth/change-password', { method: 'POST', body: JSON.stringify(body) }),

  getBootstrap: () => request('/api/bootstrap'),
  getStorefront: () => request('/api/shop/storefront'),
  getHealth: () => request('/api/shop/health'),
  getAppVersion: () => request('/api/shop/app-version'),
  getShop: () => request('/api/shop'),
  updateShop: (body) => request('/api/shop', { method: 'PUT', body: JSON.stringify(body) }),
  resetDemo: (body = {}) =>
    request('/api/shop/demo-reset', {
      method: 'POST',
      headers: { 'X-DukaanOS-Confirm': 'reset' },
      body: JSON.stringify(body),
    }),

  getDashboard: () => request('/api/dashboard'),
  getAnalytics: () => request('/api/dashboard/analytics'),

  getProducts: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.category && params.category !== 'All') qs.set('category', params.category);
    if (params.stock_filter) qs.set('stock_filter', params.stock_filter);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/products${suffix}`);
  },
  createProduct: (body) => request('/api/products', { method: 'POST', body: JSON.stringify(body) }),
  lookupBarcodeWaterfall: (code) =>
    request(`/api/products/barcode-lookup/${encodeURIComponent(code.trim())}`, {}, 12000),
  searchPhotosByName: (q) =>
    request(`/api/products/search-photos?q=${encodeURIComponent(q.trim())}`, {}, 12000),
  getProductByBarcode: (code) => request(`/api/products/by-barcode/${encodeURIComponent(code.trim())}`),
  updateProduct: (id, body) => request(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  stockIn: (id, body) => request(`/api/products/${id}/stock-in`, { method: 'POST', body: JSON.stringify(body) }),

  getSales: (limit = 40, offset = 0) => request(`/api/sales?limit=${limit}&offset=${offset}`),
  createSale: (body) => request('/api/sales', { method: 'POST', body: JSON.stringify(body) }),

  getCustomers: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.udhar_only) qs.set('udhar_only', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/customers${suffix}`);
  },
  lookupCustomerByPhone: (phone) =>
    request(`/api/customers/by-phone/${encodeURIComponent(String(phone || '').trim())}`),
  createCustomer: (body) => request('/api/customers', { method: 'POST', body: JSON.stringify(body) }),
  getUdharLedger: (id) => request(`/api/customers/${id}/udhar-ledger`),
  payUdhar: (id, body) => request(`/api/customers/${id}/udhar-pay`, { method: 'POST', body: JSON.stringify(body) }),

  getOrders: () => request('/api/orders'),
  getOrderByNumber: (orderNumber) => request(`/api/orders/by-number/${encodeURIComponent(orderNumber.trim())}`),
  createOrder: (body) => request('/api/orders', { method: 'POST', body: JSON.stringify(body) }),
  updateOrderStatus: (id, status) =>
    request(`/api/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  completeOrder: (id, body) =>
    request(`/api/orders/${id}/complete`, { method: 'POST', body: JSON.stringify(body) }),

  getExpenses: () => request('/api/expenses'),
  createExpense: (body) => request('/api/expenses', { method: 'POST', body: JSON.stringify(body) }),
  deleteExpense: (id) => request(`/api/expenses/${id}`, { method: 'DELETE' }),
};

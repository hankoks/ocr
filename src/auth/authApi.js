/**
 * ============================================
 *  LensOCR — Auth API Helper
 * ============================================
 *
 * Fetch wrapper that includes credentials (cookies) automatically.
 * Used by all authenticated API calls.
 */

export const API_BASE = import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? '' : 'http://localhost:3002');

/**
 * Authenticated fetch. Sends HttpOnly cookies automatically.
 * @param {string} url — relative (e.g. '/api/projects') or absolute
 * @param {RequestInit} options
 * @returns {Promise<Response>}
 */
export function authFetch(url, options = {}) {
  const fullUrl = url.startsWith('http') ? url : `${API_BASE}${url}`;

  return fetch(fullUrl, {
    ...options,
    credentials: 'include', // sends HttpOnly cookies
    headers: {
      ...options.headers,
      // Only set Content-Type for JSON bodies (not FormData)
      ...(!(options.body instanceof FormData) && !options.headers?.['Content-Type'] && options.body
        ? { 'Content-Type': 'application/json' }
        : {})
    }
  });
}

/**
 * Auth-specific API calls.
 */
export const authApi = {
  async login(email, password) {
    const res = await authFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    return { ok: res.ok, status: res.status, data: await res.json() };
  },

  async signup(name, email, password) {
    const res = await authFetch('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password })
    });
    return { ok: res.ok, status: res.status, data: await res.json() };
  },

  async logout() {
    const res = await authFetch('/api/auth/logout', { method: 'POST' });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  },

  async me() {
    const res = await authFetch('/api/auth/me');
    if (!res.ok) return null;
    const data = await res.json();
    return data.user || null;
  }
};

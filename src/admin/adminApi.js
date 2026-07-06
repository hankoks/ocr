/**
 * ============================================
 *  LensOCR — Admin API Client
 * ============================================
 */

import { authFetch, API_BASE } from '../auth/authApi.js';

/**
 * Fetches admin dashboard statistics.
 */
export async function fetchStats() {
  const res = await authFetch('/api/admin/v1/stats');
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Fetches paginated users.
 */
export async function fetchUsers(page = 1, limit = 20, search = '', status = '', role = '') {
  const query = new URLSearchParams({ page, limit });
  if (search) query.append('search', search);
  if (status) query.append('status', status);
  if (role) query.append('role', role);

  const res = await authFetch(`/api/admin/v1/users?${query.toString()}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Performs an action on a user (approve, reject, disable, reactivate, logout).
 */
export async function userAction(id, action) {
  const res = await authFetch(`/api/admin/v1/users/${id}/${action}`, { method: 'POST' });
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Soft deletes a user.
 */
export async function deleteUser(id) {
  const res = await authFetch(`/api/admin/v1/users/${id}`, { method: 'DELETE' });
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Updates a user's role.
 */
export async function updateUserRole(id, role) {
  const res = await authFetch(`/api/admin/v1/users/${id}/role`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role })
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Fetches a user's full profile including stats.
 */
export async function fetchUserProfile(id) {
  const res = await authFetch(`/api/admin/v1/users/${id}/profile`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}



/**
 * Fetches paginated activity logs.
 */
export async function fetchActivityLogs(page = 1, limit = 20) {
  const query = new URLSearchParams({ page, limit });
  const res = await authFetch(`/api/admin/v1/activity?${query.toString()}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Fetches paginated projects.
 */
export async function fetchProjects(page = 1, limit = 20) {
  const query = new URLSearchParams({ page, limit });
  const res = await authFetch(`/api/admin/v1/projects?${query.toString()}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Fetches activity logs.
 */
export async function fetchActivity(page = 1, limit = 20, search = '', actionFilter = '', startDate = '', endDate = '') {
  const query = new URLSearchParams({ page, limit });
  if (search) query.set('search', search);
  if (actionFilter) query.set('actionFilter', actionFilter);
  if (startDate) query.set('startDate', startDate);
  if (endDate) query.set('endDate', endDate);
  
  const res = await authFetch(`/api/admin/v1/activity?${query.toString()}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Fetches audit logs.
 */
export async function fetchAuditLogs(page = 1, limit = 20, search = '', actionFilter = '', startDate = '', endDate = '') {
  const query = new URLSearchParams({ page, limit });
  if (search) query.set('search', search);
  if (actionFilter) query.set('actionFilter', actionFilter);
  if (startDate) query.set('startDate', startDate);
  if (endDate) query.set('endDate', endDate);

  const res = await authFetch(`/api/admin/v1/logs?${query.toString()}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Fetches live sessions.
 */
export async function fetchLiveSessions() {
  const res = await authFetch('/api/admin/v1/sessions');
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Fetches recent unread notifications.
 */
export async function fetchNotifications() {
  const res = await authFetch('/api/admin/v1/notifications');
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Fetches system settings.
 */
export async function fetchSettings() {
  const res = await authFetch('/api/admin/v1/settings');
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

/**
 * Updates system settings.
 */
export async function updateSettings(settings) {
  const res = await authFetch('/api/admin/v1/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings })
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
}

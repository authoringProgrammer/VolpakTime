const API = '/api';
let _tokens = null;

export function saveTokens(t) {
  _tokens = t;
  try { localStorage.setItem('vt_tokens', JSON.stringify(t)); } catch (e) { /* no-op */ }
}

export function loadTokens() {
  if (_tokens) return _tokens;
  try { _tokens = JSON.parse(localStorage.getItem('vt_tokens')); } catch (e) { /* no-op */ }
  return _tokens;
}

export function clearTokens() {
  _tokens = null;
  try { localStorage.removeItem('vt_tokens'); } catch (e) { /* no-op */ }
}

async function refreshToken() {
  const t = loadTokens();
  if (!t?.refresh_token) return false;
  try {
    const res = await fetch(API + '/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: t.refresh_token })
    });
    if (!res.ok) return false;
    const data = await res.json();
    saveTokens({ access_token: data.access_token, refresh_token: data.refresh_token, user: t.user });
    return true;
  } catch (e) { return false; }
}

export async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const t = loadTokens();
  if (t?.access_token) headers['Authorization'] = 'Bearer ' + t.access_token;

  const res = await fetch(API + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });

  if (res.status === 401 && t?.refresh_token) {
    const refreshed = await refreshToken();
    if (refreshed) return api(path, opts);
    clearTokens();
    window.location.reload();
    return null;
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Error del servidor' }));
    throw err;
  }
  return res.json();
}

export async function login(email, password) {
  const res = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json();
  if (!res.ok) throw data;
  saveTokens({ access_token: data.access_token, refresh_token: data.refresh_token, user: data.user });
  return data.user;
}

export async function apiLogout() {
  const t = loadTokens();
  try { await api('/auth/logout', { method: 'POST', body: { refresh_token: t?.refresh_token } }); } catch (e) { /* no-op */ }
  clearTokens();
}

export async function tryWindowsAuth() {
  const res = await fetch(API + '/auth/windows', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) throw data;
  saveTokens({ access_token: data.access_token, refresh_token: data.refresh_token, user: data.user });
  return data.user;
}

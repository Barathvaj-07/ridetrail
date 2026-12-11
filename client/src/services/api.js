const API_BASE = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'ridetrail_auth_token';
const REFRESH_KEY = 'ridetrail_refresh_token';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

export function setAuthSession(token, refreshToken) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);

  if (refreshToken !== undefined) {
    if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
    else localStorage.removeItem(REFRESH_KEY);
  }
}

// Keep backward-compatible helper
export function setAuthToken(token) {
  setAuthSession(token, token ? undefined : null);
}

let refreshPromise = null;

async function tryRefreshSession() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;

  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Refresh failed');
        const data = await res.json();
        setAuthSession(data.token, data.refreshToken);
        return data.token;
      })
      .catch(() => {
        setAuthSession(null, null);
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiRequest(
  endpoint,
  { timeoutMs = 15000, retries = 0, skipRefresh = false, ...options } = {}
) {
  let attempt = 0;

  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const token = getAuthToken();
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      };

      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);

      // Silent access token refresh on 401
      if (response.status === 401 && !skipRefresh && getRefreshToken()) {
        const newToken = await tryRefreshSession();
        if (newToken) {
          return apiRequest(endpoint, { ...options, timeoutMs, retries, skipRefresh: true });
        }
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const err = new Error(data.error || `Request failed (${response.status})`);
        err.status = response.status;
        err.missingKey = data.missingKey;
        throw err;
      }
      return data;
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        if (attempt < retries) {
          attempt++;
          continue;
        }
        throw new Error('Request timed out. Please check your connection and retry.');
      }
      if (attempt < retries && (!err.status || err.status >= 500)) {
        attempt++;
        await new Promise((r) => setTimeout(r, 400 * attempt));
        continue;
      }
      throw err;
    }
  }
}

export async function fetchConfigStatus() {
  return apiRequest('/config/status', { timeoutMs: 5000 });
}

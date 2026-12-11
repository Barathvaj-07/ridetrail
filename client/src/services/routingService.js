/**
 * Routing Service Layer
 * Calls backend /api/routing/options proxy (uses OpenRouteService when ORS_API_KEY is set,
 * otherwise OSRM with real road geometry, alternatives, and avoid-highway / detour options).
 */

import { apiRequest } from './api.js';

const ROUTE_CACHE_PREFIX = 'ridetrail_route_cache_';

export async function computeThreeRouteOptions(waypoints) {
  if (!waypoints || waypoints.length < 2) return { routes: [], provider: 'none' };

  const cacheKey = `${ROUTE_CACHE_PREFIX}${waypoints
    .map((w) => `${Number(w.lat).toFixed(3)},${Number(w.lng).toFixed(3)}`)
    .join('|')}`;

  try {
    const res = await apiRequest('/routing/options', {
      method: 'POST',
      body: JSON.stringify({ waypoints }),
      timeoutMs: 14000,
      retries: 1,
    });
    try {
      localStorage.setItem(cacheKey, JSON.stringify(res));
    } catch {
      // Ignore quota error
    }
    return { ...res, offlineCached: false };
  } catch (err) {
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        return { ...JSON.parse(raw), offlineCached: true, error: err.message };
      }
    } catch {
      // Ignore parse error
    }
    throw err;
  }
}

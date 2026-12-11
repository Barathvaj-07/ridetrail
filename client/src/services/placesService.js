/**
 * Places Service Layer
 * Calls real backend proxy endpoints powered by Nominatim/Photon (geocoding)
 * and Overpass + Wikipedia/Wikimedia Commons (sightseeing spots & biker essentials).
 * Maintains instant localStorage SWR cache for fast repeat loads & offline resilience.
 */

import { apiRequest } from './api.js';

const SPOTS_CACHE_PREFIX = 'ridetrail_spots_cache_';
const ESSENTIALS_CACHE_PREFIX = 'ridetrail_essentials_cache_';

export function getCachedSpotsInstant(lat, lng) {
  try {
    const cacheKey = `${SPOTS_CACHE_PREFIX}${lat.toFixed(1)}_${lng.toFixed(1)}`;
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.spots) && parsed.spots.length > 0 ? parsed.spots : null;
  } catch {
    return null;
  }
}

export function getCachedEssentialsInstant(lat, lng) {
  try {
    const cacheKey = `${ESSENTIALS_CACHE_PREFIX}${lat.toFixed(1)}_${lng.toFixed(1)}`;
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.essentials) && parsed.essentials.length > 0
      ? parsed.essentials
      : null;
  } catch {
    return null;
  }
}

export async function searchLocations(query) {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const res = await apiRequest(`/places/geocode?q=${encodeURIComponent(trimmed)}`, {
    timeoutMs: 6500,
    retries: 1,
  });
  return res.results || [];
}

export async function reverseGeocode(lat, lng) {
  const res = await apiRequest(`/places/reverse?lat=${lat}&lng=${lng}`, {
    timeoutMs: 5500,
  });
  return res.label || `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
}

export async function searchSightseeingSpots(lat, lng, radiusKm = 45) {
  const cacheKey = `${SPOTS_CACHE_PREFIX}${lat.toFixed(1)}_${lng.toFixed(1)}`;
  try {
    const res = await apiRequest(
      `/places/spots?lat=${lat}&lng=${lng}&radiusKm=${radiusKm}`,
      { timeoutMs: 12000, retries: 1 }
    );
    const spots = res.spots || [];
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ spots, cachedAt: new Date().toISOString() }));
    } catch {
      // Ignore storage error
    }
    return { spots, offlineFallback: false, source: res.source };
  } catch (err) {
    const cached = getCachedSpotsInstant(lat, lng);
    if (cached) {
      return { spots: cached, offlineFallback: true, error: err.message };
    }
    throw err;
  }
}

export async function searchNearbyEssentials(lat, lng, radiusKm = 25) {
  const cacheKey = `${ESSENTIALS_CACHE_PREFIX}${lat.toFixed(1)}_${lng.toFixed(1)}`;
  try {
    const res = await apiRequest(
      `/places/essentials?lat=${lat}&lng=${lng}&radiusKm=${radiusKm}`,
      { timeoutMs: 12000, retries: 1 }
    );
    const essentials = res.essentials || [];
    try {
      localStorage.setItem(
        cacheKey,
        JSON.stringify({ essentials, cachedAt: new Date().toISOString() })
      );
    } catch {
      // Ignore storage error
    }
    return { essentials, offlineFallback: false, source: res.source };
  } catch (err) {
    const cached = getCachedEssentialsInstant(lat, lng);
    if (cached) {
      return { essentials: cached, offlineFallback: true, error: err.message };
    }
    throw err;
  }
}

export async function getPlaceDetail(id, { name, lat, lng, category } = {}) {
  const params = new URLSearchParams();
  if (name) params.set('name', name);
  if (lat) params.set('lat', String(lat));
  if (lng) params.set('lng', String(lng));
  if (category) params.set('category', category);
  return apiRequest(`/places/detail/${encodeURIComponent(id)}?${params.toString()}`, {
    timeoutMs: 10000,
  });
}

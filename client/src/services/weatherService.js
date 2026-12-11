import { apiRequest } from './api.js';

const WEATHER_CACHE_PREFIX = 'ridetrail_weather_';

export async function getWeatherForLocation(lat, lng) {
  const key = `${WEATHER_CACHE_PREFIX}${lat.toFixed(2)}_${lng.toFixed(2)}`;
  try {
    const data = await apiRequest(`/weather?lat=${lat}&lng=${lng}`, {
      timeoutMs: 9000,
      retries: 1,
    });
    try {
      localStorage.setItem(key, JSON.stringify({ data, savedAt: Date.now() }));
    } catch {
      // Ignore storage quota
    }
    return { ...data, offlineCached: false };
  } catch (err) {
    try {
      const cached = localStorage.getItem(key);
      if (cached) {
        const parsed = JSON.parse(cached);
        return { ...parsed.data, offlineCached: true };
      }
    } catch {
      // Ignore parse error
    }
    throw err;
  }
}

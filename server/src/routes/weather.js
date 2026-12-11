import express from 'express';
import { CacheRepo } from '../db.js';

const router = express.Router();

const WMO_LABELS = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Snowfall',
  80: 'Rain showers',
  81: 'Heavy rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
};

// GET /api/weather?lat=...&lng=...
router.get('/', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Valid lat and lng required.' });
  }

  const cacheKey = `weather:${lat.toFixed(2)}:${lng.toFixed(2)}`;
  const cached = await CacheRepo.get(cacheKey);
  if (cached) return res.json(cached);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,rain,weather_code,wind_speed_10m,visibility&hourly=temperature_2m,precipitation_probability,weather_code,visibility&daily=sunrise,sunset&timezone=auto&forecast_days=2`;
    const apiRes = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!apiRes.ok) throw new Error(`Open-Meteo HTTP ${apiRes.status}`);
    const data = await apiRes.json();

    const cur = data.current || {};
    const hourlyTimes = data.hourly?.time || [];
    const hourlyRainProb = data.hourly?.precipitation_probability || [];
    const hourlyVis = data.hourly?.visibility || [];
    const hourlyCodes = data.hourly?.weather_code || [];

    const nowMs = Date.now();
    const alerts = [];
    let maxRainProb = 0;
    let minVisibilityM = 20000;

    for (let i = 0; i < Math.min(hourlyTimes.length, 24); i++) {
      const tMs = new Date(hourlyTimes[i]).getTime();
      if (tMs >= nowMs - 3600000 && tMs <= nowMs + 12 * 3600000) {
        const prob = hourlyRainProb[i] ?? 0;
        const vis = hourlyVis[i] ?? 20000;
        maxRainProb = Math.max(maxRainProb, prob);
        minVisibilityM = Math.min(minVisibilityM, vis);
      }
    }

    if (maxRainProb >= 50 || (cur.rain ?? 0) > 0.2) {
      alerts.push({
        severity: maxRainProb >= 75 ? 'high' : 'medium',
        type: 'rain',
        message: `Rain alert: Up to ${maxRainProb}% chance of rain in the next 12 hours. Pack waterproofs & watch for slick corners.`,
      });
    }
    if (minVisibilityM < 2500 || cur.weather_code === 45 || cur.weather_code === 48) {
      alerts.push({
        severity: 'high',
        type: 'visibility',
        message: `Low visibility warning (${Math.round(
          minVisibilityM / 100
        ) / 10} km). Watch for mountain fog on ghat sections.`,
      });
    }
    if (hourlyCodes.slice(0, 12).some((c) => c >= 95)) {
      alerts.push({
        severity: 'high',
        type: 'storm',
        message: 'Thunderstorm activity forecast along this corridor. Plan shelter stops early.',
      });
    }

    const result = {
      current: {
        temperatureC: cur.temperature_2m ?? null,
        windKmh: cur.wind_speed_10m ?? null,
        visibilityKm: cur.visibility ? Math.round((cur.visibility / 1000) * 10) / 10 : null,
        precipitationMm: cur.precipitation ?? 0,
        weatherCode: cur.weather_code ?? 0,
        condition: WMO_LABELS[cur.weather_code] || 'Clear',
      },
      sunrise: data.daily?.sunrise?.[0] || null,
      sunset: data.daily?.sunset?.[0] || null,
      maxRainProbNext12h: maxRainProb,
      alerts,
      source: 'open-meteo',
    };

    await CacheRepo.set(cacheKey, result, 15);
    return res.json(result);
  } catch (err) {
    console.error('Weather error:', err.message);
    return res.status(503).json({ error: 'Weather service unavailable.', details: err.message });
  }
});

export default router;

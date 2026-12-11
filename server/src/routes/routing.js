import express from 'express';
import { getEnvConfig } from '../config/env.js';
import { CacheRepo } from '../db.js';

const router = express.Router();

const OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving';
const ORS_URL = 'https://api.openrouteservice.org/v2/directions/driving-car/geojson';
const GOOGLE_ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Decode Google Encoded Polyline string into [[lat, lng], ...]
 */
function decodePolyline(encoded) {
  if (!encoded) return [];
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

async function callGoogleRoutes(
  waypoints,
  { avoidHighways = false, alternatives = false, travelMode = 'TWO_WHEELER' } = {},
  apiKey
) {
  const start = waypoints[0];
  const end = waypoints[waypoints.length - 1];
  const intermediates = waypoints.slice(1, -1).map((w) => ({
    location: { latLng: { latitude: Number(w.lat), longitude: Number(w.lng) } },
  }));

  const body = {
    origin: { location: { latLng: { latitude: Number(start.lat), longitude: Number(start.lng) } } },
    destination: { location: { latLng: { latitude: Number(end.lat), longitude: Number(end.lng) } } },
    ...(intermediates.length > 0 ? { intermediates } : {}),
    travelMode,
    computeAlternativeRoutes: alternatives && intermediates.length === 0,
    ...(avoidHighways ? { routeModifiers: { avoidHighways: true } } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  const res = await fetch(GOOGLE_ROUTES_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters',
    },
    body: JSON.stringify(body),
    signal: controller.signal,
  });
  clearTimeout(timer);

  if (!res.ok) {
    const errText = await res.text();
    // Retry with DRIVE if TWO_WHEELER is unsupported in this region
    if (travelMode === 'TWO_WHEELER' && res.status === 400) {
      return callGoogleRoutes(waypoints, { avoidHighways, alternatives, travelMode: 'DRIVE' }, apiKey);
    }
    throw new Error(`Google Routes HTTP ${res.status}: ${errText}`);
  }

  const data = await res.json();
  if (!data.routes?.length) throw new Error('Google Routes returned no routes');

  return data.routes.map((route) => {
    const steps = [];
    for (const leg of route.legs || []) {
      for (const s of leg.steps || []) {
        if (!s.navigationInstruction?.instructions) continue;
        steps.push({
          instruction: s.navigationInstruction.instructions,
          distanceKm: Math.round(((s.distanceMeters || 0) / 1000) * 10) / 10,
          road: 'Road',
        });
      }
    }
    const sec = parseInt(String(route.duration || '0s'), 10) || 0;
    return {
      distanceKm: Math.round(((route.distanceMeters || 0) / 1000) * 10) / 10,
      durationMin: Math.max(5, Math.round(sec / 60)),
      coordinates: decodePolyline(route.polyline?.encodedPolyline),
      steps: steps.slice(0, 32),
    };
  });
}

async function callOrs(waypoints, { avoidHighways = false, alternatives = false } = {}, apiKey) {
  const coordinates = waypoints.map((p) => [Number(p.lng), Number(p.lat)]);
  const body = {
    coordinates,
    instructions: true,
    ...(avoidHighways ? { options: { avoid_features: ['highways'] } } : {}),
    ...(alternatives && waypoints.length === 2
      ? { alternative_routes: { target_count: 2, weight_factor: 1.4 } }
      : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  const res = await fetch(ORS_URL, {
    method: 'POST',
    headers: {
      Authorization: apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: controller.signal,
  });
  clearTimeout(timer);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenRouteService HTTP ${res.status}: ${errText}`);
  }
  const geo = await res.json();
  const feature = geo.features?.[0];
  if (!feature) throw new Error('No ORS route returned');

  const summary = feature.properties?.summary || {};
  const steps = [];
  for (const seg of feature.properties?.segments || []) {
    for (const s of seg.steps || []) {
      steps.push({
        instruction: s.instruction,
        distanceKm: Math.round((s.distance / 1000) * 10) / 10,
        road: s.name || 'Local road',
      });
    }
  }

  return {
    distanceKm: Math.round(((summary.distance || 0) / 1000) * 10) / 10,
    durationMin: Math.max(5, Math.round((summary.duration || 0) / 60)),
    coordinates: feature.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    steps: steps.slice(0, 32),
  };
}

async function callOsrm(waypoints, { alternatives = false } = {}) {
  const coordStr = waypoints.map((p) => `${Number(p.lng)},${Number(p.lat)}`).join(';');
  const url = `${OSRM_BASE}/${coordStr}?overview=full&geometries=geojson&steps=true&alternatives=${
    alternatives ? 'true' : 'false'
  }`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const res = await fetch(url, { signal: controller.signal });
  clearTimeout(timer);
  if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
  const data = await res.json();
  if (!data.routes?.length) throw new Error('OSRM returned no routes');

  return data.routes.map((route) => {
    const steps = [];
    for (const leg of route.legs || []) {
      for (const step of leg.steps || []) {
        if (step.distance < 25 && step.maneuver?.type !== 'arrive') continue;
        const action = step.maneuver?.modifier
          ? `${step.maneuver.type} ${step.maneuver.modifier}`
          : step.maneuver?.type || 'Continue';
        steps.push({
          instruction: `${action.charAt(0).toUpperCase() + action.slice(1)}${
            step.name ? ` onto ${step.name}` : ''
          }`,
          distanceKm: Math.round((step.distance / 1000) * 10) / 10,
          road: step.name || 'Road',
        });
      }
    }
    return {
      distanceKm: Math.round((route.distance / 1000) * 10) / 10,
      durationMin: Math.max(5, Math.round(route.duration / 60)),
      coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      steps: steps.slice(0, 32),
    };
  });
}

// POST /api/routing/options — Hybrid: Google Routes (TWO_WHEELER) -> ORS -> OSRM
router.post('/options', async (req, res) => {
  try {
    const { waypoints } = req.body;
    if (!Array.isArray(waypoints) || waypoints.length < 2) {
      return res.status(400).json({ error: 'At least 2 waypoints are required for routing.' });
    }

    const { googleServerKey, orsApiKey } = getEnvConfig();
    const cacheKey = `route:${googleServerKey ? 'g' : orsApiKey ? 'ors' : 'osrm'}:${waypoints
      .map((w) => `${Number(w.lat).toFixed(3)},${Number(w.lng).toFixed(3)}`)
      .join('|')}`;
    const cached = await CacheRepo.get(cacheKey);
    if (cached) return res.json(cached);

    const start = waypoints[0];
    const end = waypoints[waypoints.length - 1];
    const midLat = (Number(start.lat) + Number(end.lat)) / 2;
    const midLng = (Number(start.lng) + Number(end.lng)) / 2;
    const dLat = Number(end.lat) - Number(start.lat);
    const dLng = Number(end.lng) - Number(start.lng);
    const span = Math.max(0.02, Math.hypot(dLat, dLng));

    const scenicDetour = {
      lat: midLat + (-dLng / span) * Math.min(0.055, span * 0.28),
      lng: midLng + (dLat / span) * Math.min(0.055, span * 0.28),
    };
    const longDetour = {
      lat: midLat - (-dLng / span) * Math.min(0.085, span * 0.42),
      lng: midLng - (dLat / span) * Math.min(0.085, span * 0.42),
    };

    let shortestData;
    let scenicData;
    let longData;
    let provider = 'osrm';

    // 1. Try Google Routes API (TWO_WHEELER) if GOOGLE_SERVER_KEY is present
    if (googleServerKey) {
      try {
        provider = 'google-routes-two-wheeler';
        const baseList = await callGoogleRoutes(waypoints, { alternatives: true }, googleServerKey);
        shortestData = baseList[0];

        try {
          const scenicList = await callGoogleRoutes(
            waypoints,
            { avoidHighways: true },
            googleServerKey
          );
          scenicData =
            Math.abs(scenicList[0].distanceKm - shortestData.distanceKm) > 1.0
              ? scenicList[0]
              : (
                  await callGoogleRoutes(
                    [start, scenicDetour, ...waypoints.slice(1)],
                    { avoidHighways: true },
                    googleServerKey
                  )
                )[0];
        } catch {
          scenicData = baseList[1] || shortestData;
        }

        try {
          const longList = await callGoogleRoutes(
            [start, longDetour, ...waypoints.slice(1)],
            { avoidHighways: true },
            googleServerKey
          );
          longData = longList[0];
        } catch {
          longData = scenicData;
        }
      } catch (gErr) {
        console.warn('Google Routes fallback to ORS/OSRM:', gErr.message);
        shortestData = null;
      }
    }

    // 2. Fallback to OpenRouteService if configured
    if (!shortestData && orsApiKey) {
      provider = 'openrouteservice';
      shortestData = await callOrs(waypoints, { alternatives: true }, orsApiKey);
      try {
        scenicData = await callOrs(waypoints, { avoidHighways: true }, orsApiKey);
      } catch {
        scenicData = await callOrs([start, scenicDetour, ...waypoints.slice(1)], {}, orsApiKey);
      }
      longData = await callOrs(
        [start, scenicDetour, ...waypoints.slice(1, -1), longDetour, end],
        { avoidHighways: true },
        orsApiKey
      );
    }

    // 3. Fallback to free OSRM (run Shortest, Scenic, and Long requests in parallel!)
    if (!shortestData) {
      provider = 'osrm';
      const [baseSettled, scenicSettled, longSettled] = await Promise.allSettled([
        callOsrm(waypoints, { alternatives: true }),
        callOsrm([start, scenicDetour, ...waypoints.slice(1)]),
        callOsrm([start, longDetour, ...waypoints.slice(1)]),
      ]);

      if (baseSettled.status !== 'fulfilled' || !baseSettled.value?.length) {
        throw baseSettled.reason || new Error('OSRM failed');
      }

      const osrmBase = baseSettled.value;
      shortestData = osrmBase[0];

      if (osrmBase[1] && Math.abs(osrmBase[1].distanceKm - shortestData.distanceKm) > 1.5) {
        scenicData = osrmBase[1];
      } else if (scenicSettled.status === 'fulfilled' && scenicSettled.value?.[0]) {
        scenicData = scenicSettled.value[0];
      } else {
        scenicData = shortestData;
      }

      if (longSettled.status === 'fulfilled' && longSettled.value?.[0]) {
        longData = longSettled.value[0];
      } else {
        longData = scenicData;
      }
    }

    const straightSpanKm = haversineKm(start.lat, start.lng, end.lat, end.lng);
    const routes = [
      {
        id: 'shortest',
        title: 'Shortest Route',
        badge: 'Fastest ETA',
        tagline: 'Direct primary roads for minimum travel time',
        color: '#3b82f6',
        distanceKm: shortestData.distanceKm,
        durationMin: shortestData.durationMin,
        roadQuality: 'Primary & highway tarmac',
        scenicRating: 3.5,
        traffic: 'Moderate',
        fuelStops: Math.max(1, Math.round(shortestData.distanceKm / 20)),
        attractionsCount: Math.max(1, waypoints.length - 1),
        avoidsHighways: false,
        coordinates: shortestData.coordinates,
        steps: shortestData.steps,
      },
      {
        id: 'scenic',
        title: 'Scenic / Twisties Route',
        badge: 'Rider Pick',
        tagline: 'Curvy secondary corridors & ridge detours avoiding main highways',
        color: '#f97316',
        distanceKm: scenicData.distanceKm,
        durationMin: scenicData.durationMin,
        roadQuality: 'Winding hill & country tarmac',
        scenicRating: 4.9,
        traffic: 'Low',
        fuelStops: Math.max(1, Math.round(scenicData.distanceKm / 25)),
        attractionsCount: waypoints.length + 1,
        avoidsHighways: true,
        coordinates: scenicData.coordinates,
        steps: scenicData.steps,
      },
      {
        id: 'long',
        title: 'Long Explorer Route',
        badge: 'Extended Loop',
        tagline: 'Longer panoramic loop with extra saddle time and scenic detours',
        color: '#10b981',
        distanceKm: longData.distanceKm,
        durationMin: longData.durationMin,
        roadQuality: 'Mixed scenic tarmac & valley roads',
        scenicRating: 4.7,
        traffic: 'Very Low',
        fuelStops: Math.max(1, Math.round(longData.distanceKm / 25)),
        attractionsCount: waypoints.length + 3,
        avoidsHighways: true,
        coordinates: longData.coordinates,
        steps: longData.steps,
      },
    ];

    const payload = { provider, straightSpanKm: Math.round(straightSpanKm * 10) / 10, routes };
    await CacheRepo.set(cacheKey, payload, 20);
    return res.json(payload);
  } catch (err) {
    console.error('Routing error:', err.message);
    return res.status(503).json({
      error: 'Live routing API failed to compute road geometry. Please retry.',
      details: err.message,
    });
  }
});

export default router;

import express from 'express';
import { CacheRepo, PostRepo, UserRepo } from '../db.js';
import { getEnvConfig } from '../config/env.js';
import { SEED_ESSENTIALS, SEED_SPOTS } from '../data/seedData.js';

const router = express.Router();

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];
const inflightRequests = new Map();
const endpointCooldownUntil = new Map();
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org';
const PHOTON_URL = 'https://photon.komoot.io/api';
const WIKI_API = 'https://en.wikipedia.org/w/api.php';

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
 * Parse OSM opening_hours tag into openHour, closeHour, and open-now boolean
 */
function parseOpeningHours(rawHours) {
  if (!rawHours) {
    return { openingHoursText: '06:00 AM – 07:00 PM (Est.)', openHour: 6, closeHour: 19, isOpen: true };
  }
  const normalized = rawHours.trim();
  if (normalized === '24/7') {
    return { openingHoursText: 'Open 24 Hours', openHour: 0, closeHour: 24, isOpen: true };
  }
  const timeMatch = normalized.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (timeMatch) {
    const openHour = Number(timeMatch[1]) + Number(timeMatch[2]) / 60;
    const closeHour = Number(timeMatch[3]) + Number(timeMatch[4]) / 60;
    const now = new Date();
    const cur = now.getHours() + now.getMinutes() / 60;
    const isOpen = closeHour > openHour ? cur >= openHour && cur <= closeHour : cur >= openHour || cur <= closeHour;
    return { openingHoursText: normalized, openHour, closeHour, isOpen };
  }
  return { openingHoursText: normalized, openHour: 6, closeHour: 20, isOpen: true };
}

async function fetchOverpass(query, timeoutMs = 6500) {
  let lastError = null;
  const now = Date.now();
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const cooldown = endpointCooldownUntil.get(endpoint) || 0;
    if (cooldown > now) continue;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(endpoint, {
        method: 'POST',
        body: `data=${encodeURIComponent(query)}`,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'RideTrail/2.0 (motorcycle-travel-app)',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.status === 429) {
        endpointCooldownUntil.set(endpoint, Date.now() + 60 * 1000);
        lastError = new Error(`Overpass ${endpoint} rate-limited (429)`);
        continue;
      }
      const bodyText = await res.text();
      if (res.ok && bodyText.trim().startsWith('{')) {
        return JSON.parse(bodyText);
      }
      lastError = new Error(`Overpass ${endpoint} HTTP ${res.status} (non-JSON response)`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Overpass API unavailable');
}

function dedupInflight(key, fn) {
  if (inflightRequests.has(key)) return inflightRequests.get(key);
  const promise = fn().finally(() => inflightRequests.delete(key));
  inflightRequests.set(key, promise);
  return promise;
}

/**
 * Enrich spots with real descriptions & photos from Wikipedia / Wikimedia Commons API
 */
async function fetchWikipediaGeoMap(lat, lng, radiusMeters = 15000) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `${WIKI_API}?action=query&generator=geosearch&ggscoord=${lat}|${lng}&ggsradius=${Math.min(
      radiusMeters,
      10000
    )}&ggslimit=25&prop=coordinates|pageimages|extracts&pithumbsize=800&exintro=1&explaintext=1&exsentences=2&format=json&origin=*`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'RideTrail/2.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {});
    return pages.map((p) => ({
      pageid: p.pageid,
      title: p.title,
      lat: p.coordinates?.[0]?.lat ?? null,
      lng: p.coordinates?.[0]?.lon ?? null,
      extract: p.extract || '',
      photo: p.thumbnail?.source || '',
    }));
  } catch {
    return [];
  }
}

async function fetchWikipediaSummaryByTitle(title) {
  if (!title) return null;
  try {
    const clean = title.includes(':') ? title.split(':').pop() : title;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean)}`,
      { signal: controller.signal, headers: { 'User-Agent': 'RideTrail/2.0' } }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      extract: data.extract || '',
      photo: data.originalimage?.source || data.thumbnail?.source || '',
    };
  } catch {
    return null;
  }
}

function mapOverpassSpot(el, wikiPages) {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (!lat || !lng || !el.tags?.name) return null;

  const t = el.tags;
  let category = 'viewpoint';
  let bestTime = 'morning';
  let bestTimeLabel = '07:00 – 11:00 (Best light)';

  if (t.waterway === 'waterfall' || t.natural === 'waterfall') {
    category = 'waterfall';
    bestTime = 'morning';
    bestTimeLabel = '07:30 – 10:30 (Low crowd)';
  } else if (t.historic === 'fort' || t.historic === 'castle') {
    category = 'fort';
    bestTime = 'morning';
    bestTimeLabel = '07:30 – 11:00 (Cool ridge weather)';
  } else if (t.amenity === 'place_of_worship') {
    category = 'temple';
    bestTime = 'midday';
    bestTimeLabel = '09:00 – 13:00 (Open hours)';
  } else if (t.natural === 'beach') {
    category = 'beach';
    bestTime = 'sunset';
    bestTimeLabel = '16:30 – 18:45 (Golden hour)';
  } else if (t.natural === 'water' || t.water === 'reservoir') {
    category = 'lake';
    bestTime = 'sunset';
    bestTimeLabel = '16:30 – 18:30 (Water reflections)';
  } else if (t.leisure === 'park' || t.leisure === 'nature_reserve') {
    category = 'park';
    bestTime = 'morning';
    bestTimeLabel = '07:00 – 10:00 (Fresh air)';
  } else if (t.historic) {
    category = 'heritage';
    bestTime = 'midday';
    bestTimeLabel = '09:30 – 15:00';
  } else if (t.tourism === 'viewpoint' || t.natural === 'peak' || t.mountain_pass === 'yes') {
    category = t.mountain_pass === 'yes' ? 'ghat' : 'viewpoint';
    bestTime = 'sunrise';
    bestTimeLabel = '06:00 – 08:30 (Clear vista)';
  }

  const parsedHours = parseOpeningHours(t.opening_hours);
  const nameLower = t.name.toLowerCase();
  const wikiMatch = wikiPages.find(
    (w) =>
      w.title.toLowerCase().includes(nameLower) ||
      nameLower.includes(w.title.toLowerCase().split('(')[0].trim())
  );

  return {
    id: `osm-spot-${el.id}`,
    name: t.name,
    category,
    lat,
    lng,
    photo: wikiMatch?.photo || t.image || '',
    wikipediaTag: t.wikipedia || '',
    description:
      wikiMatch?.extract ||
      t.description ||
      `${category.charAt(0).toUpperCase() + category.slice(1)} mapped from OpenStreetMap.`,
    bestTime,
    bestTimeLabel,
    openHour: parsedHours.openHour,
    closeHour: parsedHours.closeHour,
    openingHoursText: parsedHours.openingHoursText,
    suggestedDurationMin: category === 'fort' ? 60 : 40,
    crowdPeakHours: [12, 16],
    roadQuality: t.surface ? `Surface: ${t.surface}` : 'Local approach road',
    scenicScore: wikiMatch ? 9.1 : 8.5,
    elevationM: t.ele ? Number(t.ele) : null,
    source: 'overpass+wikipedia',
  };
}

function mapOverpassEssential(el, originLat, originLng) {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (!lat || !lng) return null;
  const t = el.tags || {};

  let category = 'restaurant';
  if (
    t.shop === 'motorcycle_repair' ||
    t.craft === 'motorcycle_repair' ||
    t.repair === 'motorcycle' ||
    t.shop === 'car_repair'
  ) {
    category = 'mechanic';
  } else if (t.shop === 'motorcycle') {
    category = 'dealership';
  } else if (t.amenity === 'fuel' || t.amenity === 'charging_station') {
    category = 'fuel';
  } else if (t.amenity === 'atm' || t.amenity === 'bank') {
    category = 'atm';
  } else if (
    t.tourism === 'hotel' ||
    t.tourism === 'hostel' ||
    t.tourism === 'guest_house' ||
    t.tourism === 'resort'
  ) {
    category = 'stay';
  } else if (t.shop === 'tyres') {
    category = 'puncture';
  }

  const parsedHours = parseOpeningHours(t.opening_hours);
  const address = [t['addr:housenumber'], t['addr:street'], t['addr:city'] || t['addr:town']]
    .filter(Boolean)
    .join(', ');

  const services = [];
  if (t.fuel?.octane_95 === 'yes') services.push('95 Octane');
  if (t.amenity === 'charging_station') services.push('EV Charging');
  if (t.internet_access === 'wlan') services.push('Wi-Fi');
  if (t.parking) services.push(`Parking: ${t.parking}`);
  if (services.length === 0) {
    services.push(
      category === 'mechanic'
        ? 'Motorcycle / Roadside Repair'
        : category === 'fuel'
        ? 'Fuel & Air'
        : 'OpenStreetMap Verified'
    );
  }

  return {
    id: `osm-ess-${el.id}`,
    name: t.name || t.brand || t.operator || `${category.toUpperCase()} Station`,
    category,
    brand: t.brand || '',
    lat,
    lng,
    distanceKm: Math.round(haversineKm(originLat, originLng, lat, lng) * 10) / 10,
    rating: null, // Computed from real community reviews if present
    reviewCount: 0,
    isOpen: parsedHours.isOpen,
    hours: parsedHours.openingHoursText,
    phone: t.phone || t['contact:phone'] || t['contact:mobile'] || '',
    address: address || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    services,
    bikerHighlight:
      t.shop === 'motorcycle_repair'
        ? 'Dedicated motorcycle workshop'
        : t.shop === 'motorcycle'
        ? `${t.brand || 'Motorcycle'} showroom & service`
        : t.amenity === 'charging_station'
        ? 'EV charging point'
        : '',
    emergency: category === 'mechanic' || category === 'puncture',
    source: 'overpass',
  };
}

const GOOGLE_PLACES_NEARBY_URL = 'https://places.googleapis.com/v1/places:searchNearby';
const GOOGLE_PLACE_DETAIL_URL = 'https://places.googleapis.com/v1/places';
const GOOGLE_GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json';

function mapGoogleTypeToEssentialCategory(types = [], primaryType = '') {
  const all = new Set([primaryType, ...types]);
  if (all.has('motorcycle_repair')) return 'mechanic';
  if (all.has('car_repair')) return 'mechanic';
  if (all.has('motorcycle_dealer')) return 'dealership';
  if (all.has('tire_shop')) return 'puncture';
  if (all.has('electric_vehicle_charging_station') || all.has('gas_station')) return 'fuel';
  if (all.has('lodging') || all.has('hotel') || all.has('hostel') || all.has('resort_hotel')) return 'stay';
  if (all.has('atm') || all.has('bank')) return 'atm';
  return 'restaurant';
}

function mapGoogleTypeToSpotCategory(types = [], primaryType = '') {
  const all = new Set([primaryType, ...types]);
  if (all.has('hindu_temple') || all.has('place_of_worship')) return 'temple';
  if (all.has('park') || all.has('national_park')) return 'park';
  if (all.has('beach')) return 'beach';
  if (all.has('historical_landmark') || all.has('historical_place') || all.has('monument')) return 'heritage';
  return 'viewpoint';
}

async function searchGoogleNearby({ lat, lng, radiusMeters, includedTypes, apiKey, maxResultCount = 20 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const res = await fetch(GOOGLE_PLACES_NEARBY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      // Minimal field mask to minimize Places SKU billing on list requests
      'X-Goog-FieldMask':
        'places.id,places.displayName,places.location,places.types,places.primaryType,places.formattedAddress,places.businessStatus',
    },
    body: JSON.stringify({
      locationRestriction: {
        circle: {
          center: { latitude: lat, longitude: lng },
          radius: Math.min(50000, Math.max(1000, radiusMeters)),
        },
      },
      includedTypes,
      maxResultCount,
    }),
    signal: controller.signal,
  });
  clearTimeout(timer);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Places HTTP ${res.status}: ${errText}`);
  }
  const data = await res.json();
  return data.places || [];
}

// GET /api/places/spots?lat=...&lng=...&radiusKm=...
router.get('/spots', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radiusKm = Math.min(Number(req.query.radiusKm) || 45, 80);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
  }

  const { googleServerKey } = getEnvConfig();
  // Coarse ~11km grid cache key so slider tweaks reuse cached area data instantly
  const cacheKey = `spots:${googleServerKey ? 'g' : 'osm'}:${lat.toFixed(1)}:${lng.toFixed(1)}`;
  const cached = await CacheRepo.get(cacheKey);
  if (cached) {
    return res.json({
      spots: cached,
      cached: true,
      source: googleServerKey ? 'google-places' : 'overpass+wikipedia',
    });
  }

  const radiusMeters = Math.round(radiusKm * 1000);

  if (googleServerKey) {
    try {
      const gPlaces = await searchGoogleNearby({
        lat,
        lng,
        radiusMeters,
        includedTypes: [
          'tourist_attraction',
          'natural_feature',
          'historical_landmark',
          'park',
          'hindu_temple',
        ],
        apiKey: googleServerKey,
        maxResultCount: 20,
      });

      const mapped = gPlaces
        .filter((p) => p.location && p.displayName?.text)
        .map((p) => {
          const cat = mapGoogleTypeToSpotCategory(p.types, p.primaryType);
          return {
            id: p.id,
            googlePlaceId: p.id,
            name: p.displayName.text,
            category: cat,
            lat: p.location.latitude,
            lng: p.location.longitude,
            photo: '',
            description: p.formattedAddress || 'Google Places attraction',
            bestTime: cat === 'viewpoint' ? 'sunrise' : 'morning',
            bestTimeLabel: cat === 'viewpoint' ? '06:00 – 08:30 (Clear vista)' : '07:30 – 11:00',
            openHour: 6,
            closeHour: 19,
            openingHoursText: 'Tap for live Google hours',
            suggestedDurationMin: cat === 'heritage' ? 60 : 40,
            crowdPeakHours: [12, 16],
            roadQuality: 'Paved approach',
            scenicScore: 9.0,
            source: 'google-places',
          };
        });

      await CacheRepo.set(cacheKey, mapped, 30);
      return res.json({ spots: mapped, cached: false, source: 'google-places' });
    } catch (gErr) {
      console.warn('Google Places spots fallback to Overpass:', gErr.message);
    }
  }

  const deg = Math.min(0.15, Math.max(0.08, radiusKm / 111));
  const bbox = `${(lat - deg).toFixed(3)},${(lng - deg).toFixed(3)},${(lat + deg).toFixed(3)},${(
    lng + deg
  ).toFixed(3)}`;
  const query = `
    [out:json][timeout:6];
    (
      node["tourism"~"viewpoint|attraction"]["name"](${bbox});
      node["natural"~"waterfall|peak|beach"]["name"](${bbox});
      node["historic"~"fort|castle|monument|ruins"]["name"](${bbox});
    );
    out 25;
  `;

  try {
    const rawSpots = await dedupInflight(cacheKey, async () => {
      // Run Wikipedia (~300ms) + Overpass (max 5.5s) in parallel; if Overpass lags, return Wikipedia spots immediately!
      const [wikiPages, overpassResult] = await Promise.all([
        fetchWikipediaGeoMap(lat, lng, radiusMeters),
        fetchOverpass(query, 5500).catch(() => null),
      ]);

      const osmMapped = (overpassResult?.elements || [])
        .map((el) => mapOverpassSpot(el, wikiPages))
        .filter(Boolean);

      // Supplement with Wikipedia landmark spots so responses are fast (<1s) even if Overpass is congested
      const wikiSpots = wikiPages
        .filter((w) => w.lat && w.lng && w.title)
        .filter(
          (w) =>
            !osmMapped.some(
              (o) =>
                o.name.toLowerCase() === w.title.toLowerCase() ||
                haversineKm(o.lat, o.lng, w.lat, w.lng) < 0.8
            )
        )
        .map((w) => ({
          id: `wiki-spot-${w.pageid || w.title.replace(/\W+/g, '-').toLowerCase()}`,
          name: w.title,
          category: 'heritage',
          lat: w.lat,
          lng: w.lng,
          photo: w.photo || '',
          description: w.extract || `${w.title} landmark discovered via Wikipedia Geosearch.`,
          bestTime: 'morning',
          bestTimeLabel: '07:00 – 11:00 (Morning ride)',
          openHour: 6,
          closeHour: 19,
          openingHoursText: '06:00 AM – 07:00 PM',
          suggestedDurationMin: 40,
          crowdPeakHours: [12, 16],
          roadQuality: 'Local road approach',
          scenicScore: 8.8,
          source: 'wikipedia',
        }));

      const combined = [...osmMapped, ...wikiSpots].slice(0, 30);
      if (combined.length > 0) {
        await CacheRepo.set(cacheKey, combined, 45);
      }
      return combined;
    });

    if (rawSpots.length > 0) {
      return res.json({ spots: rawSpots, cached: false, source: 'overpass+wikipedia' });
    }
    throw new Error('No spots returned from Overpass or Wikipedia');
  } catch (err) {
    console.warn('Overpass spots fallback:', err.message);
    const seedFallback = SEED_SPOTS.filter(
      (s) => haversineKm(lat, lng, s.lat, s.lng) <= Math.max(radiusKm, 60)
    );
    if (seedFallback.length > 0) {
      return res.json({ spots: seedFallback, cached: true, staleFallback: true, source: 'seed-fallback' });
    }
    return res.status(503).json({
      error: 'Overpass / Wikipedia places service is busy. Retry in a moment.',
      details: err.message,
    });
  }
});

// GET /api/places/essentials?lat=...&lng=...&radiusKm=...
router.get('/essentials', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radiusKm = Math.min(Number(req.query.radiusKm) || 25, 50);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
  }

  const { googleServerKey } = getEnvConfig();
  const cacheKey = `essentials:${googleServerKey ? 'g' : 'osm'}:${lat.toFixed(1)}:${lng.toFixed(1)}`;
  const cached = await CacheRepo.get(cacheKey);
  if (cached) {
    return res.json({
      essentials: cached,
      cached: true,
      source: googleServerKey ? 'google-places' : 'overpass',
    });
  }

  if (googleServerKey) {
    try {
      const radiusMeters = Math.round(radiusKm * 1000);
      const [motoShops, hospitality] = await Promise.all([
        searchGoogleNearby({
          lat,
          lng,
          radiusMeters,
          includedTypes: [
            'motorcycle_repair',
            'motorcycle_dealer',
            'car_repair',
            'gas_station',
            'electric_vehicle_charging_station',
          ],
          apiKey: googleServerKey,
          maxResultCount: 20,
        }),
        searchGoogleNearby({
          lat,
          lng,
          radiusMeters,
          includedTypes: ['lodging', 'restaurant', 'cafe', 'atm'],
          apiKey: googleServerKey,
          maxResultCount: 20,
        }),
      ]);

      const mergedMap = new Map();
      for (const p of [...motoShops, ...hospitality]) {
        if (!p.location || !p.displayName?.text) continue;
        const cat = mapGoogleTypeToEssentialCategory(p.types, p.primaryType);
        mergedMap.set(p.id, {
          id: p.id,
          googlePlaceId: p.id,
          name: p.displayName.text,
          category: cat,
          brand: '',
          lat: p.location.latitude,
          lng: p.location.longitude,
          distanceKm:
            Math.round(haversineKm(lat, lng, p.location.latitude, p.location.longitude) * 10) / 10,
          rating: null,
          reviewCount: 0,
          isOpen: p.businessStatus !== 'CLOSED_TEMPORARILY',
          hours: 'Tap place for live hours & phone',
          phone: '',
          address: p.formattedAddress || '',
          services: [p.primaryType?.replace(/_/g, ' ') || cat],
          bikerHighlight:
            cat === 'mechanic'
              ? 'Priority repair & breakdown assistance'
              : cat === 'dealership'
              ? 'Authorized motorcycle showroom'
              : '',
          emergency: cat === 'mechanic' || cat === 'puncture',
          source: 'google-places',
        });
      }

      const items = Array.from(mergedMap.values()).sort((a, b) => a.distanceKm - b.distanceKm);
      await CacheRepo.set(cacheKey, items, 20);
      return res.json({ essentials: items, cached: false, source: 'google-places' });
    } catch (gErr) {
      console.warn('Google Places essentials fallback to Overpass:', gErr.message);
    }
  }

  const deg = Math.min(0.12, Math.max(0.05, radiusKm / 111));
  const bbox = `${(lat - deg).toFixed(3)},${(lng - deg).toFixed(3)},${(lat + deg).toFixed(3)},${(
    lng + deg
  ).toFixed(3)}`;
  const query = `
    [out:json][timeout:6];
    (
      node["shop"~"motorcycle_repair|car_repair|motorcycle|tyres"](${bbox});
      node["craft"="motorcycle_repair"](${bbox});
      node["amenity"~"fuel|charging_station|restaurant|cafe|atm"](${bbox});
      node["tourism"~"hotel|hostel|guest_house|resort"](${bbox});
    );
    out 50;
  `;

  try {
    const items = await dedupInflight(cacheKey, async () => {
      const json = await fetchOverpass(query, 6500);
      const mapped = (json.elements || [])
        .map((el) => mapOverpassEssential(el, lat, lng))
        .filter(Boolean)
        .sort((a, b) => a.distanceKm - b.distanceKm);

      await CacheRepo.set(cacheKey, mapped, 30);
      return mapped;
    });

    return res.json({ essentials: items, cached: false, source: 'overpass' });
  } catch (err) {
    console.warn('Overpass essentials fallback:', err.message);
    const seedFallback = SEED_ESSENTIALS.filter(
      (e) => haversineKm(lat, lng, e.lat, e.lng) <= Math.max(radiusKm, 50)
    ).map((e) => ({
      ...e,
      distanceKm: Math.round(haversineKm(lat, lng, e.lat, e.lng) * 10) / 10,
    }));
    if (seedFallback.length > 0) {
      return res.json({
        essentials: seedFallback,
        cached: true,
        staleFallback: true,
        source: 'seed-fallback',
      });
    }
    return res.status(503).json({
      error: 'Overpass essentials API is temporarily busy. Please retry.',
      details: err.message,
    });
  }
});

// GET /api/places/geocode?q=...
router.get('/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ results: [] });

  const { googleServerKey } = getEnvConfig();
  const cacheKey = `geo:${googleServerKey ? 'g' : 'osm'}:${q.toLowerCase()}`;
  const cached = await CacheRepo.get(cacheKey);
  if (cached) return res.json({ results: cached, cached: true });

  if (googleServerKey) {
    try {
      const gRes = await fetch(
        `${GOOGLE_GEOCODE_URL}?address=${encodeURIComponent(q)}&key=${encodeURIComponent(
          googleServerKey
        )}`
      );
      if (gRes.ok) {
        const gData = await gRes.json();
        if (gData.status === 'OK' && gData.results?.length) {
          const results = gData.results.slice(0, 6).map((item) => ({
            label: item.formatted_address,
            lat: item.geometry.location.lat,
            lng: item.geometry.location.lng,
          }));
          await CacheRepo.set(cacheKey, results, 120);
          return res.json({ results, source: 'google-geocoding' });
        }
      }
    } catch {
      // Fall back to Nominatim/Photon
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const nomRes = await fetch(
      `${NOMINATIM_URL}/search?format=json&limit=6&q=${encodeURIComponent(q)}`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'RideTrail/2.0 (motorcycle-companion)', Accept: 'application/json' },
      }
    );
    clearTimeout(timer);

    if (nomRes.ok) {
      const data = await nomRes.json();
      const results = data.map((item) => ({
        label: item.display_name.split(',').slice(0, 3).join(', '),
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
      }));
      await CacheRepo.set(cacheKey, results, 120);
      return res.json({ results });
    }
    throw new Error('Nominatim failed');
  } catch {
    // Fallback to Photon geocoder
    try {
      const pRes = await fetch(`${PHOTON_URL}/?q=${encodeURIComponent(q)}&limit=6`);
      const pData = await pRes.json();
      const results = (pData.features || []).map((f) => ({
        label: [f.properties.name, f.properties.city, f.properties.country]
          .filter(Boolean)
          .join(', '),
        lat: f.geometry.coordinates[1],
        lng: f.geometry.coordinates[0],
      }));
      return res.json({ results });
    } catch (err) {
      return res.status(503).json({ error: 'Geocoding service unavailable.', details: err.message });
    }
  }
});

// GET /api/places/reverse?lat=...&lng=...
router.get('/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Valid lat and lng required.' });
  }

  const { googleServerKey } = getEnvConfig();
  if (googleServerKey) {
    try {
      const gRes = await fetch(
        `${GOOGLE_GEOCODE_URL}?latlng=${lat},${lng}&key=${encodeURIComponent(googleServerKey)}`
      );
      if (gRes.ok) {
        const gData = await gRes.json();
        const first = gData.results?.[0];
        if (first?.formatted_address) {
          return res.json({
            label: first.formatted_address.split(',').slice(0, 2).join(', '),
            source: 'google-geocoding',
          });
        }
      }
    } catch {
      // Fall back to Nominatim
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const nomRes = await fetch(`${NOMINATIM_URL}/reverse?format=json&lat=${lat}&lon=${lng}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'RideTrail/2.0' },
    });
    clearTimeout(timer);
    if (!nomRes.ok) throw new Error('Reverse geocode error');
    const data = await nomRes.json();
    const addr = data.address || {};
    const label =
      addr.town ||
      addr.city ||
      addr.suburb ||
      addr.village ||
      addr.county ||
      data.display_name?.split(',')[0] ||
      `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
    return res.json({ label });
  } catch {
    return res.json({ label: `${lat.toFixed(3)}, ${lng.toFixed(3)}` });
  }
});

// GET /api/places/detail/:id — Place Detail page aggregating Wikipedia + community posts & reviews
router.get('/detail/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, lat, lng, category } = req.query;

    const allPosts = await PostRepo.find({}, { limit: 200 });
    const placePosts = allPosts.filter(
      (p) =>
        p.taggedPlace?.id === id ||
        (name && p.taggedPlace?.name?.toLowerCase() === String(name).toLowerCase())
    );

    const users = await UserRepo.getAll();
    const userMap = new Map(users.map((u) => [u.id, UserRepo.publicProfile(u)]));

    const enrichedPosts = placePosts.map((p) => ({
      ...p,
      author: userMap.get(p.authorId) || null,
    }));

    const ratings = placePosts.map((p) => p.review?.rating).filter((r) => Number.isFinite(r));
    const avgRating = ratings.length
      ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
      : null;

    const pros = Array.from(
      new Set(placePosts.flatMap((p) => p.review?.pros || []).filter(Boolean))
    );
    const cons = Array.from(
      new Set(placePosts.flatMap((p) => p.review?.cons || []).filter(Boolean))
    );
    const photos = placePosts
      .flatMap((p) => (p.media || []).filter((m) => m.type === 'image').map((m) => m.url))
      .slice(0, 12);

    let wiki = null;
    if (name) {
      wiki = await fetchWikipediaSummaryByTitle(String(name));
    }

    const { googleServerKey } = getEnvConfig();
    let googleDetail = null;
    if (googleServerKey && id && !id.startsWith('osm-') && !id.startsWith('spot-') && !id.startsWith('place-')) {
      try {
        const dRes = await fetch(`${GOOGLE_PLACE_DETAIL_URL}/${encodeURIComponent(id)}`, {
          headers: {
            'X-Goog-Api-Key': googleServerKey,
            // Fetch Pro/Enterprise detail fields only on detail click
            'X-Goog-FieldMask':
              'id,displayName,rating,userRatingCount,regularOpeningHours,nationalPhoneNumber,formattedAddress,editorialSummary',
          },
        });
        if (dRes.ok) {
          googleDetail = await dRes.json();
        }
      } catch {
        googleDetail = null;
      }
    }

    return res.json({
      place: {
        id,
        name: googleDetail?.displayName?.text || name || placePosts[0]?.taggedPlace?.name || id,
        category: category || placePosts[0]?.taggedPlace?.category || 'viewpoint',
        lat: Number(lat) || placePosts[0]?.taggedPlace?.lat || null,
        lng: Number(lng) || placePosts[0]?.taggedPlace?.lng || null,
        description: googleDetail?.editorialSummary?.text || wiki?.extract || '',
        heroPhoto: photos[0] || wiki?.photo || '',
        avgRating: avgRating ?? googleDetail?.rating ?? null,
        reviewCount: ratings.length || googleDetail?.userRatingCount || 0,
        phone: googleDetail?.nationalPhoneNumber || '',
        openingHours: googleDetail?.regularOpeningHours?.weekdayDescriptions || [],
        address: googleDetail?.formattedAddress || '',
        pros,
        cons,
        photos,
        googlePlacesActive: Boolean(googleServerKey),
      },
      posts: enrichedPosts,
    });
  } catch (err) {
    console.error('Place detail error:', err);
    return res.status(500).json({ error: 'Failed to load place details.' });
  }
});

export default router;

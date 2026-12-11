/**
 * Time-Based Sightseeing Itinerary Engine
 * Integrates:
 * - Opening & closing hours
 * - Ideal visit windows (sunrise/morning/midday/afternoon/sunset)
 * - Crowd peaks
 * - Open-Meteo weather & visibility warnings
 * - SunCalc sunset ride-safety deadline
 * - Visited places filtering ("Hide visited places")
 */

import { getTimes } from 'suncalc';
import {
  decimalToTimeLabel,
  estimatedRoadKm,
  estimateRideMinutes,
  timeStringToDecimal,
} from '../utils/geo.js';

const CACHE_KEY = 'ridetrail_cached_itinerary_v2';

function getSunsetDecimalHour(lat, lng) {
  try {
    const times = getTimes(new Date(), lat, lng);
    if (times.sunset && !Number.isNaN(times.sunset.getTime())) {
      return times.sunset.getHours() + times.sunset.getMinutes() / 60;
    }
  } catch {
    // Fallback below
  }
  return 18.25;
}

function scoreCandidate(spot, currentPos, currentHour, remainingMinutes, sunsetHour, weather) {
  const distKm = estimatedRoadKm(currentPos.lat, currentPos.lng, spot.lat, spot.lng);
  const rideMin = estimateRideMinutes(distKm);
  const arrivalHour = currentHour + rideMin / 60;
  const visitMin = spot.suggestedDurationMin || 40;
  const departHour = arrivalHour + visitMin / 60;

  const openH = spot.openHour ?? 6;
  const closeH = spot.closeHour ?? 19;
  const isOpen = arrivalHour >= openH - 0.15 && departHour <= closeH + 0.2;
  if (!isOpen) return { eligible: false, score: -999, distKm, rideMin, arrivalHour, departHour };

  if (rideMin + visitMin > remainingMinutes + 10) {
    return { eligible: false, score: -999, distKm, rideMin, arrivalHour, departHour };
  }

  let score = (spot.scenicScore || 8.5) * 8;
  score -= distKm * 1.4;

  if (spot.bestTime === 'sunrise' && arrivalHour >= 5.2 && arrivalHour <= 8.5) score += 28;
  else if (spot.bestTime === 'morning' && arrivalHour >= 6.5 && arrivalHour <= 11.2) score += 22;
  else if (spot.bestTime === 'midday' && arrivalHour >= 9.5 && arrivalHour <= 14.5) score += 18;
  else if (spot.bestTime === 'afternoon' && arrivalHour >= 13.5 && arrivalHour <= 16.8) score += 20;
  else if (spot.bestTime === 'sunset' && arrivalHour >= 16.0 && arrivalHour <= 18.8) score += 30;

  // Sunset safety: prefer wrapping up exposed ghat/waterfall stops before sunset
  if (departHour > sunsetHour + 0.25) {
    score -= 22;
  }

  // Weather sensitivity: deprioritize cliff viewpoints / waterfalls if heavy rain or dense fog
  if (weather?.maxRainProbNext12h >= 65 && (spot.category === 'waterfall' || spot.category === 'ghat')) {
    score -= 8;
  }

  if ((spot.crowdPeakHours || []).includes(Math.floor(arrivalHour))) {
    score -= 10;
  }

  return { eligible: true, score, distKm, rideMin, arrivalHour, departHour };
}

export function buildTimedItinerary({
  spots,
  startLocation,
  availableHours = 4,
  startTimeStr = '06:30',
  maxDistanceKm = 80,
  visitedIds = [],
  hideVisited = false,
  weather = null,
}) {
  const visitedSet = new Set(visitedIds);
  const startHour = timeStringToDecimal(startTimeStr);
  const sunsetHour = getSunsetDecimalHour(startLocation.lat, startLocation.lng);

  const withinRadius = spots.filter((s) => {
    const dist = estimatedRoadKm(startLocation.lat, startLocation.lng, s.lat, s.lng);
    return dist <= maxDistanceKm;
  });

  const pool = hideVisited
    ? withinRadius.filter((s) => !visitedSet.has(s.id))
    : withinRadius;

  if (withinRadius.length === 0) {
    return {
      status: 'no_places',
      message: `No sightseeing spots found within ${maxDistanceKm} km. Try widening your max distance radius or searching another area.`,
      stops: [],
      totalDistanceKm: 0,
      totalRideMin: 0,
      totalVisitMin: 0,
      totalMinutes: 0,
      startTimeLabel: decimalToTimeLabel(startHour),
      endTimeLabel: decimalToTimeLabel(startHour),
      sunsetDeadlineLabel: decimalToTimeLabel(sunsetHour),
      afterSunsetWarning: false,
      weatherAlerts: weather?.alerts || [],
    };
  }

  if (pool.length === 0 && hideVisited) {
    return {
      status: 'all_visited',
      message:
        'You have already visited every spot in this radius! Turn off "Hide visited places" or widen the distance to explore further.',
      stops: [],
      totalDistanceKm: 0,
      totalRideMin: 0,
      totalVisitMin: 0,
      totalMinutes: 0,
      startTimeLabel: decimalToTimeLabel(startHour),
      endTimeLabel: decimalToTimeLabel(startHour),
      sunsetDeadlineLabel: decimalToTimeLabel(sunsetHour),
      afterSunsetWarning: false,
      weatherAlerts: weather?.alerts || [],
    };
  }

  const totalBudgetMin = Math.round(availableHours * 60);
  const selected = [];
  const remainingPool = [...pool];
  let currentPos = startLocation;
  let currentHour = startHour;
  let remainingMin = totalBudgetMin;

  while (remainingPool.length > 0 && selected.length < 7) {
    let bestIdx = -1;
    let bestEval = null;

    for (let i = 0; i < remainingPool.length; i++) {
      const ev = scoreCandidate(
        remainingPool[i],
        currentPos,
        currentHour,
        remainingMin,
        sunsetHour,
        weather
      );
      if (ev.eligible && (!bestEval || ev.score > bestEval.score)) {
        bestEval = ev;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    const chosen = remainingPool.splice(bestIdx, 1)[0];
    selected.push(chosen);
    remainingMin -= bestEval.rideMin + (chosen.suggestedDurationMin || 40);
    currentHour = bestEval.departHour;
    currentPos = chosen;
  }

  if (selected.length === 0) {
    const nearest = [...pool].sort(
      (a, b) =>
        estimatedRoadKm(startLocation.lat, startLocation.lng, a.lat, a.lng) -
        estimatedRoadKm(startLocation.lat, startLocation.lng, b.lat, b.lng)
    )[0];

    const calculated = recalculateItinerary([nearest], startLocation, startTimeStr, visitedIds, weather);
    return {
      ...calculated,
      status: 'short_time',
      message: `Your ${availableHours}h window is tight for a multi-stop loop, so we picked the closest spot (${nearest.name}) for a quick ride.`,
    };
  }

  const result = recalculateItinerary(selected, startLocation, startTimeStr, visitedIds, weather);
  const payload = { ...result, status: 'ok', message: null };

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...payload, cachedAt: new Date().toISOString() }));
  } catch {
    // Ignore storage quota
  }

  return payload;
}

export function recalculateItinerary(
  orderedStops,
  startLocation,
  startTimeStr = '06:30',
  visitedIds = [],
  weather = null
) {
  const visitedSet = new Set(visitedIds);
  const startHour = timeStringToDecimal(startTimeStr);
  const sunsetHour = getSunsetDecimalHour(startLocation.lat, startLocation.lng);

  let cursorHour = startHour;
  let prevPoint = startLocation;
  let totalDistanceKm = 0;
  let totalRideMin = 0;
  let totalVisitMin = 0;
  let afterSunsetWarning = false;

  const stops = orderedStops.map((spot, index) => {
    const legDistanceKm = estimatedRoadKm(prevPoint.lat, prevPoint.lng, spot.lat, spot.lng);
    const legRideMin = estimateRideMinutes(legDistanceKm);
    const arrivalHour = cursorHour + legRideMin / 60;
    const visitMin = spot.suggestedDurationMin || 40;
    const departureHour = arrivalHour + visitMin / 60;

    const openH = spot.openHour ?? 6;
    const closeH = spot.closeHour ?? 19;
    const isWithinHours = arrivalHour >= openH && departureHour <= closeH;
    const isAfterSunset = departureHour > sunsetHour;
    if (isAfterSunset) afterSunsetWarning = true;

    totalDistanceKm += legDistanceKm;
    totalRideMin += legRideMin;
    totalVisitMin += visitMin;

    cursorHour = departureHour;
    prevPoint = spot;

    return {
      ...spot,
      order: index + 1,
      legDistanceKm,
      legRideMin,
      arrivalTimeLabel: decimalToTimeLabel(arrivalHour),
      departureTimeLabel: decimalToTimeLabel(departureHour),
      isWithinHours,
      isAfterSunset,
      isVisited: visitedSet.has(spot.id),
    };
  });

  return {
    stops,
    totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
    totalRideMin,
    totalVisitMin,
    totalMinutes: totalRideMin + totalVisitMin,
    startTimeLabel: decimalToTimeLabel(startHour),
    endTimeLabel: decimalToTimeLabel(cursorHour),
    sunsetDeadlineLabel: decimalToTimeLabel(sunsetHour),
    afterSunsetWarning,
    weatherAlerts: weather?.alerts || [],
  };
}

export function getCachedItinerary() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

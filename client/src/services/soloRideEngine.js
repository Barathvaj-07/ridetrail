/**
 * Solo Ride Pit-Stop & Timeline Engine
 * Generates vehicle-aware fuel stops, riding-time snack/meal breaks, and arrival ETAs
 * along a real road route polyline.
 */

import { getTimes } from 'suncalc';
import { decimalToTimeLabel, haversineKm, timeStringToDecimal } from '../utils/geo.js';

function getPointAlongPolyline(coordinates, fraction) {
  if (!coordinates || coordinates.length === 0) return null;
  const clamped = Math.max(0, Math.min(1, fraction));
  const idx = Math.min(
    coordinates.length - 1,
    Math.round(clamped * (coordinates.length - 1))
  );
  return { lat: coordinates[idx][0], lng: coordinates[idx][1] };
}

function getMealLabelForHour(decimalHour) {
  const h = ((decimalHour % 24) + 24) % 24;
  if (h >= 5.5 && h < 10.5) return { title: 'Morning Chai & Breakfast Stop', durationMin: 25 };
  if (h >= 10.5 && h < 12.5) return { title: 'Mid-Morning Coffee & Stretch', durationMin: 15 };
  if (h >= 12.5 && h < 14.75) return { title: 'Lunch & Hydration Pit-Stop', durationMin: 35 };
  if (h >= 14.75 && h < 18.25) return { title: 'Evening Chai & Snack Break', durationMin: 20 };
  return { title: 'Dinner & Hydration Stop', durationMin: 30 };
}

function findNearestEssential(essentials, point, categories, usedIds) {
  if (!point || !essentials?.length) return null;
  let best = null;
  let bestDist = 18; // max 18 km off the route point
  for (const e of essentials) {
    if (!categories.includes(e.category) || usedIds.has(e.id)) continue;
    const d = haversineKm(point.lat, point.lng, e.lat, e.lng);
    if (d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  return best;
}

export function buildSoloRideSchedule({
  from,
  to,
  route,
  bikeType = 'Motorcycle',
  fuelRangeKm = 320,
  breakIntervalMin = 90,
  startTimeStr = '06:30',
  essentials = [],
}) {
  if (!route || !route.distanceKm) return null;

  const totalKm = Number(route.distanceKm);
  const totalRideMin = Number(route.durationMin) || Math.round((totalKm / 45) * 60);
  const safeFuelSpanKm = Math.max(80, Math.round(fuelRangeKm * 0.72));
  const avgSpeedKmh = totalKm / Math.max(0.2, totalRideMin / 60);

  const stops = [];
  const usedIds = new Set();

  // 1. Schedule Fuel Stops every ~72% of vehicle fuelRangeKm
  if (totalKm > safeFuelSpanKm * 0.85) {
    for (let km = safeFuelSpanKm; km < totalKm - 15; km += safeFuelSpanKm) {
      const frac = km / totalKm;
      const pt = getPointAlongPolyline(route.coordinates, frac) || from;
      const matched = findNearestEssential(essentials, pt, ['fuel'], usedIds);
      if (matched) usedIds.add(matched.id);

      stops.push({
        id: `solo-fuel-${Math.round(km)}`,
        type: 'fuel',
        kmMark: Math.round(km * 10) / 10,
        name: matched ? `${matched.name} (Fuel)` : `Fuel Refill (~${Math.round(km)} km mark)`,
        subtitle: matched?.address || `Refuel before reserve (${bikeType} range: ${fuelRangeKm} km)`,
        lat: matched?.lat ?? pt.lat,
        lng: matched?.lng ?? pt.lng,
        durationMin: 12,
        confirmed: false,
        skipped: false,
      });
    }
  }

  // 2. Schedule Snack / Meal / Hydration Breaks by riding time interval
  const breakKmStep = Math.max(35, avgSpeedKmh * (breakIntervalMin / 60));
  const startDecimal = timeStringToDecimal(startTimeStr);

  if (totalRideMin >= breakIntervalMin * 0.75) {
    for (let km = breakKmStep; km < totalKm - 12; km += breakKmStep) {
      // Avoid duplicating right on top of a fuel stop (within 10km)
      const nearFuel = stops.find((s) => Math.abs(s.kmMark - km) < 10);
      const frac = km / totalKm;
      const pt = getPointAlongPolyline(route.coordinates, frac) || from;
      const estHourAtKm = startDecimal + (km / Math.max(15, avgSpeedKmh));
      const meal = getMealLabelForHour(estHourAtKm);
      const matched = findNearestEssential(essentials, pt, ['restaurant'], usedIds);
      if (matched) usedIds.add(matched.id);

      stops.push({
        id: `solo-snack-${Math.round(km)}`,
        type: 'snack',
        kmMark: nearFuel ? nearFuel.kmMark + 2 : Math.round(km * 10) / 10,
        name: matched ? `${matched.name} (${meal.title.split(' ')[0]})` : meal.title,
        subtitle: matched?.address || `Scheduled after ~${breakIntervalMin} min of riding`,
        lat: matched?.lat ?? pt.lat,
        lng: matched?.lng ?? pt.lng,
        durationMin: meal.durationMin,
        confirmed: false,
        skipped: false,
      });
    }
  }

  // 3. Final Destination Stop
  stops.push({
    id: 'solo-destination',
    type: 'destination',
    kmMark: totalKm,
    name: to.name || to.label || 'Destination',
    subtitle: 'Final arrival',
    lat: to.lat,
    lng: to.lng,
    durationMin: 0,
    confirmed: false,
    skipped: false,
  });

  stops.sort((a, b) => a.kmMark - b.kmMark);

  return recalculateSoloSchedule(stops, route, startTimeStr, to);
}

export function recalculateSoloSchedule(stops, route, startTimeStr, destinationPoint) {
  const totalKm = Number(route?.distanceKm) || 0;
  const totalRideMin = Number(route?.durationMin) || 60;
  const startHour = timeStringToDecimal(startTimeStr);

  let sunsetHour = 18.25;
  const targetLoc = destinationPoint || stops[stops.length - 1];
  if (targetLoc?.lat && targetLoc?.lng) {
    try {
      const t = getTimes(new Date(), targetLoc.lat, targetLoc.lng);
      if (t.sunset && !Number.isNaN(t.sunset.getTime())) {
        sunsetHour = t.sunset.getHours() + t.sunset.getMinutes() / 60;
      }
    } catch {
      // Fallback sunset
    }
  }

  let prevKm = 0;
  let cursorHour = startHour;
  let totalBreakMin = 0;

  const calculated = stops.map((stop, index) => {
    const legKm = Math.max(0, stop.kmMark - prevKm);
    const legRideMin = totalKm > 0 ? Math.round((legKm / totalKm) * totalRideMin) : 0;
    const arrivalHour = cursorHour + legRideMin / 60;
    const stopDur = stop.skipped ? 0 : stop.durationMin || 0;
    const departHour = arrivalHour + stopDur / 60;

    if (!stop.skipped) {
      totalBreakMin += stopDur;
      prevKm = stop.kmMark;
      cursorHour = departHour;
    }

    return {
      ...stop,
      order: index + 1,
      legKm: Math.round(legKm * 10) / 10,
      legRideMin,
      arrivalTimeLabel: decimalToTimeLabel(arrivalHour),
      departureTimeLabel: decimalToTimeLabel(departHour),
      afterSunset: arrivalHour > sunsetHour,
    };
  });

  return {
    stops: calculated,
    totalDistanceKm: totalKm,
    totalRideMin,
    totalBreakMin,
    totalDurationMin: totalRideMin + totalBreakMin,
    startTimeLabel: decimalToTimeLabel(startHour),
    etaLabel: decimalToTimeLabel(cursorHour),
    sunsetLabel: decimalToTimeLabel(sunsetHour),
    afterSunsetWarning: cursorHour > sunsetHour,
  };
}

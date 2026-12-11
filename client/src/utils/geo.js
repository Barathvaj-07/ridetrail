/**
 * Geographic, time, and unit conversion utilities for RideTrail.
 */

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Estimate motorcycle road distance (usually ~1.28x straight-line in ghat/hill terrain)
 */
export function estimatedRoadKm(lat1, lon1, lat2, lon2) {
  return Math.round(haversineKm(lat1, lon1, lat2, lon2) * 1.28 * 10) / 10;
}

/**
 * Estimate ride minutes assuming average ~38 km/h on scenic/ghat roads
 */
export function estimateRideMinutes(distanceKm, avgSpeedKmh = 38) {
  if (distanceKm <= 0) return 5;
  return Math.max(5, Math.round((distanceKm / avgSpeedKmh) * 60));
}

export function formatDistance(km, units = 'km') {
  const val = Number(km) || 0;
  if (units === 'miles') {
    const miles = val * 0.621371;
    return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
  }
  return `${val < 10 ? val.toFixed(1) : Math.round(val)} km`;
}

export function formatDuration(minutes) {
  const mins = Math.max(0, Math.round(minutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} hr`;
  return `${h}h ${m}m`;
}

export function timeStringToDecimal(timeStr) {
  if (!timeStr || !timeStr.includes(':')) {
    const now = new Date();
    return now.getHours() + now.getMinutes() / 60;
  }
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) + (m || 0) / 60;
}

export function decimalToTimeLabel(decimalHour) {
  const wrapped = ((decimalHour % 24) + 24) % 24;
  const hours24 = Math.floor(wrapped);
  const mins = Math.round((wrapped - hours24) * 60) % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${mins.toString().padStart(2, '0')} ${period}`;
}

export function getCurrentTimeInputString() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getPosition, getTimes } from 'suncalc';

const ThemeContext = createContext(null);
const THEME_KEY = 'ridetrail_theme_mode';

function formatClock(date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function getSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Compute Auto Day/Night state using suncalc at (lat, lng).
 * Fallback chain:
 *   1. User GPS coordinates
 *   2. Planner start location coordinates
 *   3. Device clock (06:00–18:00 = Day)
 *   4. prefers-color-scheme if time/location unavailable
 */
function evaluateAutoSolar(coords) {
  const now = new Date();
  if (!Number.isFinite(now.getTime())) {
    return {
      resolved: getSystemTheme(),
      phaseLabel: getSystemTheme() === 'dark' ? 'Night' : 'Day',
      nextSwitchLabel: '',
      inTwilightWindow: false,
      sunrise: null,
      sunset: null,
    };
  }

  let sunrise;
  let sunset;

  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
    const times = getTimes(now, coords.lat, coords.lng);
    if (
      times.sunrise instanceof Date &&
      !Number.isNaN(times.sunrise.getTime()) &&
      times.sunset instanceof Date &&
      !Number.isNaN(times.sunset.getTime())
    ) {
      sunrise = times.sunrise;
      sunset = times.sunset;
    }
  }

  // Fallback to device clock 06:00 - 18:00 if coordinates unavailable or polar edge case
  if (!sunrise || !sunset) {
    sunrise = new Date(now);
    sunrise.setHours(6, 0, 0, 0);
    sunset = new Date(now);
    sunset.setHours(18, 0, 0, 0);
  }

  const nowMs = now.getTime();
  const sunriseMs = sunrise.getTime();
  const sunsetMs = sunset.getTime();
  const isDay = nowMs >= sunriseMs && nowMs < sunsetMs;

  // 30-minute smooth transition window (±15 mins around dawn and dusk)
  const fifteenMinMs = 15 * 60 * 1000;
  const inTwilightWindow =
    Math.abs(nowMs - sunriseMs) <= fifteenMinMs || Math.abs(nowMs - sunsetMs) <= fifteenMinMs;

  let nextSwitchDate;
  let nextAction;
  let nightProgress = 0;
  if (isDay) {
    nextSwitchDate = sunset;
    nextAction = 'Night';
  } else if (nowMs < sunriseMs) {
    nextSwitchDate = sunrise;
    nextAction = 'Day';
    const prevSunsetMs = sunsetMs - 24 * 60 * 60 * 1000;
    nightProgress = Math.max(0, Math.min(1, (nowMs - prevSunsetMs) / (sunriseMs - prevSunsetMs)));
  } else {
    // After sunset: next switch is tomorrow's sunrise
    const tomorrow = new Date(nowMs + 24 * 60 * 60 * 1000);
    if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
      const tomTimes = getTimes(tomorrow, coords.lat, coords.lng);
      nextSwitchDate =
        tomTimes.sunrise && !Number.isNaN(tomTimes.sunrise.getTime())
          ? tomTimes.sunrise
          : new Date(sunriseMs + 24 * 60 * 60 * 1000);
    } else {
      nextSwitchDate = new Date(sunriseMs + 24 * 60 * 60 * 1000);
    }
    nextAction = 'Day';
    nightProgress = Math.max(
      0,
      Math.min(1, (nowMs - sunsetMs) / Math.max(1, nextSwitchDate.getTime() - sunsetMs))
    );
  }

  const dayProgress = isDay
    ? Math.max(0, Math.min(1, (nowMs - sunriseMs) / Math.max(1, sunsetMs - sunriseMs)))
    : 0;

  const twilightWindowMs = 25 * 60 * 1000;
  let solarPhase = isDay ? 'day' : 'night';
  if (Math.abs(nowMs - sunriseMs) <= twilightWindowMs) solarPhase = 'dawn';
  else if (Math.abs(nowMs - sunsetMs) <= twilightWindowMs) solarPhase = 'dusk';

  let sunAltitude = isDay ? Math.sin(dayProgress * Math.PI) * 1.1 : -0.3;
  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
    const pos = getPosition(now, coords.lat, coords.lng);
    if (Number.isFinite(pos?.altitude)) sunAltitude = pos.altitude;
  }

  return {
    resolved: isDay ? 'light' : 'dark',
    phaseLabel: isDay ? 'Day' : 'Night',
    solarPhase,
    dayProgress,
    nightProgress,
    sunAltitude,
    nextSwitchLabel: `${nextAction} at ${formatClock(nextSwitchDate)}`,
    inTwilightWindow,
    sunrise,
    sunset,
  };
}

export function ThemeProvider({ children }) {
  const [themePreference, setThemePreferenceState] = useState(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'auto') return saved;
    return 'auto'; // Default for new users
  });

  const [gpsCoords, setGpsCoords] = useState(null);
  const [plannerCoords, setPlannerCoords] = useState(null);
  const [tick, setTick] = useState(0);

  // Listen to GPS if already granted or available without prompting aggressively on mount,
  // or update when geolocation permissions allow
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((perm) => {
          if (perm.state === 'granted') {
            navigator.geolocation.getCurrentPosition(
              (pos) => setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
              () => {}
            );
          }
        })
        .catch(() => {});
    }
  }, []);

  // Re-evaluate solar state every minute
  useEffect(() => {
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const activeCoords = gpsCoords || plannerCoords;

  const autoSolar = useMemo(
    () => evaluateAutoSolar(activeCoords),
    [activeCoords?.lat, activeCoords?.lng, tick]
  );

  const resolvedTheme =
    themePreference === 'auto'
      ? autoSolar.resolved
      : themePreference === 'dark'
      ? 'dark'
      : 'light';

  useEffect(() => {
    const root = document.documentElement;
    if (autoSolar.inTwilightWindow && themePreference === 'auto') {
      root.classList.add('theme-twilight-transition');
    } else {
      root.classList.remove('theme-twilight-transition');
    }

    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    localStorage.setItem(THEME_KEY, themePreference);
  }, [resolvedTheme, themePreference, autoSolar.inTwilightWindow]);

  const setThemePreference = useCallback((mode) => {
    const valid = ['light', 'dark', 'auto'].includes(mode) ? mode : 'auto';
    setThemePreferenceState(valid);
  }, []);

  const cycleTheme = useCallback(() => {
    setThemePreferenceState((curr) =>
      curr === 'auto' ? 'light' : curr === 'light' ? 'dark' : 'auto'
    );
  }, []);

  const updateThemeLocation = useCallback((coords, isGps = false) => {
    if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) return;
    if (isGps) setGpsCoords({ lat: coords.lat, lng: coords.lng });
    else setPlannerCoords({ lat: coords.lat, lng: coords.lng });
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme: resolvedTheme,
        themePreference,
        setThemePreference,
        cycleTheme,
        toggleTheme: cycleTheme,
        isDark: resolvedTheme === 'dark',
        autoLabel:
          themePreference === 'auto' ? `Auto · ${autoSolar.phaseLabel}` : null,
        nextSwitchLabel:
          themePreference === 'auto' ? autoSolar.nextSwitchLabel : '',
        solarTimes: {
          sunrise: autoSolar.sunrise,
          sunset: autoSolar.sunset,
          inTwilightWindow: autoSolar.inTwilightWindow,
          solarPhase: autoSolar.solarPhase || (resolvedTheme === 'dark' ? 'night' : 'day'),
          dayProgress: autoSolar.dayProgress ?? 0.5,
          nightProgress: autoSolar.nightProgress ?? 0.5,
          sunAltitude: autoSolar.sunAltitude ?? 0.5,
        },
        updateThemeLocation,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

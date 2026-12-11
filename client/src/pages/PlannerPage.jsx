import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Clock,
  CloudRain,
  Compass,
  EyeOff,
  Gift,
  Heart,
  LocateFixed,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sunset,
  Trash2,
  Users,
  WifiOff,
} from 'lucide-react';
import RideMap from '../components/RideMap.jsx';
import SoloRidePanel from '../components/SoloRidePanel.jsx';
import VisitedModal from '../components/VisitedModal.jsx';
import SuggestToRiderModal from '../components/SuggestToRiderModal.jsx';
import { CardListSkeleton } from '../components/Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { PRESET_LOCATIONS } from '../data/fallbackData.js';
import { apiRequest } from '../services/api.js';
import {
  buildTimedItinerary,
  getCachedItinerary,
  recalculateItinerary,
} from '../services/itineraryEngine.js';
import {
  getCachedSpotsInstant,
  reverseGeocode,
  searchLocations,
  searchSightseeingSpots,
} from '../services/placesService.js';
import { getWeatherForLocation } from '../services/weatherService.js';
import { formatDistance, formatDuration } from '../utils/geo.js';

const TIME_PRESETS = [
  { label: '2h Quick', hours: 2 },
  { label: '3h Loop', hours: 3 },
  { label: '5h Half Day', hours: 5 },
  { label: '8h Full Day', hours: 8 },
];

export default function PlannerPage() {
  const navigate = useNavigate();
  const { isAuthenticated, preferences, visitedIds, favoriteIds, toggleFavorite, saveRoute } =
    useAuth();
  const {
    startLocation,
    setStartLocation,
    userGpsLocation,
    setUserGpsLocation,
    availableHours,
    setAvailableHours,
    startTimeStr,
    setStartTimeStr,
    maxDistanceKm,
    setMaxDistanceKm,
    itinerary,
    setItinerary,
    setActiveRouteTarget,
    showToast,
  } = useRide();

  const [locationQuery, setLocationQuery] = useState(startLocation.label);
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [gpsStatus, setGpsStatus] = useState('');
  const [hideVisited, setHideVisited] = useState(false);

  const [allSpots, setAllSpots] = useState([]);
  const [weather, setWeather] = useState(null);
  const [missedNearby, setMissedNearby] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [offlineBanner, setOfflineBanner] = useState(false);
  const [visitedModalSpot, setVisitedModalSpot] = useState(null);
  const [suggestSpot, setSuggestSpot] = useState(null);
  const [showAddStopPanel, setShowAddStopPanel] = useState(false);
  const [plannerTab, setPlannerTab] = useState('sightseeing'); // 'sightseeing' | 'solo'

  const searchTimerRef = useRef(null);

  // Fetch spots, weather, and missed-nearby ONLY when startLocation changes (with instant SWR cache display)
  const fetchAreaData = async (overrideLoc = startLocation) => {
    const instantCached = getCachedSpotsInstant(overrideLoc.lat, overrideLoc.lng);
    if (instantCached) {
      setAllSpots(instantCached);
      setLoading(false);
    } else {
      setLoading(true);
      setAllSpots([]);
      setItinerary(null);
    }
    setApiError('');
    setOfflineBanner(false);
    try {
      const [spotsRes, weatherRes, missedRes] = await Promise.all([
        searchSightseeingSpots(overrideLoc.lat, overrideLoc.lng, 55),
        getWeatherForLocation(overrideLoc.lat, overrideLoc.lng).catch(() => null),
        apiRequest(
          `/suggestions/missed-nearby?lat=${overrideLoc.lat}&lng=${overrideLoc.lng}&radiusKm=55`
        ).catch(() => ({ places: [] })),
      ]);

      setAllSpots(spotsRes.spots || []);
      setWeather(weatherRes);
      setMissedNearby(missedRes.places || []);
      if (spotsRes.offlineFallback || weatherRes?.offlineCached) {
        setOfflineBanner(true);
      }
    } catch (err) {
      const cached = getCachedItinerary();
      if (cached) {
        setItinerary(cached);
        setOfflineBanner(true);
      } else {
        setApiError(err.message || 'Failed to load sightseeing spots from Overpass API.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAreaData(startLocation);
  }, [startLocation.lat, startLocation.lng]);

  // Recompute itinerary locally in memory whenever time, radius, or visited filters change
  useEffect(() => {
    if (loading && allSpots.length === 0) return;
    const plan = buildTimedItinerary({
      spots: allSpots,
      startLocation,
      availableHours,
      startTimeStr,
      maxDistanceKm,
      visitedIds,
      hideVisited,
      weather,
    });
    setItinerary(plan);
  }, [
    allSpots,
    weather,
    startLocation.lat,
    startLocation.lng,
    availableHours,
    startTimeStr,
    maxDistanceKm,
    hideVisited,
    visitedIds.length,
    loading,
  ]);

  const generatePlan = () => fetchAreaData(startLocation);

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('denied');
      return;
    }
    setGpsStatus('detecting');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserGpsLocation({ lat, lng, accuracy: pos.coords.accuracy });
        let name = `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
        try {
          name = await reverseGeocode(lat, lng);
        } catch {
          // Keep coordinates if reverse geocode fails
        }
        const loc = { lat, lng, label: `${name} (GPS)` };
        setStartLocation(loc);
        setLocationQuery(loc.label);
        setGpsStatus('');
        showToast(`Location set to ${name}`, 'success');
      },
      () => {
        setGpsStatus('denied');
      },
      { timeout: 7000, enableHighAccuracy: true }
    );
  };

  const handleSearchChange = (val) => {
    setLocationQuery(val);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (val.trim().length < 2) {
      setLocationSuggestions([]);
      return;
    }
    searchTimerRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(val);
        setLocationSuggestions(results);
      } catch {
        setLocationSuggestions([]);
      }
    }, 300);
  };

  const selectLocation = (loc) => {
    setStartLocation(loc);
    setLocationQuery(loc.label);
    setLocationSuggestions([]);
  };

  const updateOrderedStops = (nextStops) => {
    const recalculated = recalculateItinerary(
      nextStops,
      startLocation,
      startTimeStr,
      visitedIds,
      weather
    );
    setItinerary((prev) => ({
      ...prev,
      ...recalculated,
      status: nextStops.length === 0 ? 'empty' : 'ok',
      message: null,
    }));
  };

  const moveStop = (index, direction) => {
    if (!itinerary?.stops) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= itinerary.stops.length) return;
    const copy = [...itinerary.stops];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    updateOrderedStops(copy);
  };

  const removeStop = (spotId) => {
    if (!itinerary?.stops) return;
    updateOrderedStops(itinerary.stops.filter((s) => s.id !== spotId));
  };

  const addStop = (spot) => {
    const current = itinerary?.stops || [];
    if (current.some((s) => s.id === spot.id)) return;
    updateOrderedStops([...current, spot]);
    setShowAddStopPanel(false);
    showToast(`Added ${spot.name} & recalculated timings`, 'success');
  };

  const availableToAdd = useMemo(() => {
    const currentIds = new Set((itinerary?.stops || []).map((s) => s.id));
    return allSpots.filter((s) => !currentIds.has(s.id));
  }, [allSpots, itinerary]);

  const unaddedMissedNearby = useMemo(() => {
    const currentIds = new Set((itinerary?.stops || []).map((s) => s.id));
    return missedNearby.filter((m) => !currentIds.has(m.id));
  }, [missedNearby, itinerary]);

  const handleOpenRoutes = (singleStop = null) => {
    if (singleStop) {
      setActiveRouteTarget({
        title: `Ride to ${singleStop.name}`,
        waypoints: [startLocation, singleStop],
      });
    } else if (itinerary?.stops?.length) {
      setActiveRouteTarget({
        title: `${itinerary.stops.length}-Stop Sightseeing Loop`,
        waypoints: [startLocation, ...itinerary.stops],
      });
    }
    navigate('/routes');
  };

  const handleSavePlannedRoute = async () => {
    if (!itinerary?.stops?.length) return;
    if (!isAuthenticated) {
      showToast('Sign in to save itineraries to My Rides', 'info');
      navigate('/login');
      return;
    }
    try {
      await saveRoute({
        name: `${startLocation.label.split(',')[0]} ${availableHours}h Trail`,
        routeType: preferences.preferScenic ? 'scenic' : 'shortest',
        distanceKm: itinerary.totalDistanceKm,
        durationMin: itinerary.totalRideMin,
        startLabel: startLocation.label,
        stops: itinerary.stops.map((s) => s.name),
        roadQuality: 'Scenic Sightseeing Loop',
        scenicRating: 4.8,
        completed: false,
      });
      showToast('Itinerary saved to My Rides!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleFavorite = async (spotId) => {
    if (!isAuthenticated) {
      showToast('Sign in to bookmark favorite riding spots', 'info');
      return;
    }
    await toggleFavorite(spotId);
  };

  const mapPreviewRoutes = useMemo(() => {
    if (!itinerary?.stops?.length) return [];
    return [
      {
        id: 'preview',
        color: '#f97316',
        coordinates: [
          [startLocation.lat, startLocation.lng],
          ...itinerary.stops.map((s) => [s.lat, s.lng]),
        ],
      },
    ];
  }, [itinerary, startLocation]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6">
      {/* Header + Weather Pill */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
            <Compass className="h-3.5 w-3.5" /> Live Overpass + Open-Meteo Sightseeing Planner
          </span>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Plan Your Sightseeing Ride
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {weather?.current && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
              <CloudRain className="h-4 w-4 text-sky-500" />
              <span>
                {weather.current.temperatureC}°C • {weather.current.condition} • Sunset{' '}
                {itinerary?.sunsetDeadlineLabel || '6:15 PM'}
              </span>
            </div>
          )}
          {!isAuthenticated && (
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-orange-500/30 bg-orange-500/10 px-3.5 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-500/20 dark:text-orange-300"
            >
              Guest mode • Sign in to save log
            </Link>
          )}
        </div>
      </div>

      {/* Mode Tabs: Sightseeing Loop vs Solo Ride */}
      <div
        className="mt-5 inline-grid grid-cols-2 rounded-2xl bg-slate-200/80 p-1 dark:bg-slate-900"
        role="tablist"
        aria-label="Planner mode"
      >
        <button
          type="button"
          role="tab"
          aria-selected={plannerTab === 'sightseeing'}
          onClick={() => setPlannerTab('sightseeing')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
            plannerTab === 'sightseeing'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Compass className="h-4 w-4 text-orange-500" />
          Sightseeing Loop
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={plannerTab === 'solo'}
          onClick={() => setPlannerTab('solo')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
            plannerTab === 'solo'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Navigation className="h-4 w-4 text-orange-500" />
          Solo Ride (From → To)
        </button>
      </div>

      {plannerTab === 'solo' ? (
        <SoloRidePanel />
      ) : (
        <>
          {/* Offline / Cached notice */}
      {offlineBanner && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <WifiOff className="h-5 w-5 shrink-0 text-amber-500" />
          <span>
            Network is slow or offline. Showing cached Overpass/weather data from your last session.
          </span>
        </div>
      )}

      {/* Weather & Sunset Safety Warnings */}
      {(weather?.alerts?.length > 0 || itinerary?.afterSunsetWarning) && (
        <div className="mt-4 space-y-2">
          {(weather?.alerts || []).map((al, i) => (
            <div
              key={i}
              className="flex items-start gap-2.5 rounded-2xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-xs sm:text-sm text-sky-900 dark:text-sky-200"
            >
              <CloudRain className="h-4 w-4 shrink-0 text-sky-500 mt-0.5" />
              <span>{al.message}</span>
            </div>
          ))}
          {itinerary?.afterSunsetWarning && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <Sunset className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
              <span>
                Sunset safety deadline: Local sunset is at{' '}
                <strong>{itinerary.sunsetDeadlineLabel}</strong>. Consider starting earlier or
                dropping a stop to finish ghat roads before dark.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Main Split Grid */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          {/* Planner Input Card */}
          <section
            aria-label="Ride planner parameters"
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="relative">
              <label
                htmlFor="start-location-input"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                Starting Location (Nominatim / Photon Search)
              </label>
              <div className="mt-2 flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="start-location-input"
                    type="text"
                    value={locationQuery}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder="Search city, town, or pass..."
                    className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50 pl-10 pr-4 text-sm font-medium text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleDetectGps}
                  disabled={gpsStatus === 'detecting'}
                  className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-orange-500 dark:hover:bg-orange-600 cursor-pointer"
                >
                  <LocateFixed className={`h-4 w-4 ${gpsStatus === 'detecting' ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">
                    {gpsStatus === 'detecting' ? 'Locating...' : 'Use GPS'}
                  </span>
                </button>
              </div>

              {locationSuggestions.length > 0 && (
                <ul className="absolute z-30 mt-1.5 w-full rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  {locationSuggestions.map((loc) => (
                    <li key={`${loc.label}-${loc.lat}`}>
                      <button
                        type="button"
                        onClick={() => selectLocation(loc)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-orange-500/10 hover:text-orange-600 dark:text-slate-200 dark:hover:text-orange-400 cursor-pointer"
                      >
                        <MapPin className="h-4 w-4 shrink-0 text-orange-500" />
                        <span className="truncate">{loc.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {gpsStatus === 'denied' && (
              <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                Location permission was denied. Search your starting point above or pick a hub below:
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5">
              {PRESET_LOCATIONS.map((hub) => {
                const active = startLocation.label === hub.label;
                return (
                  <button
                    key={hub.label}
                    type="button"
                    onClick={() => selectLocation(hub)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-orange-500 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {hub.label.split(',')[0]}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="available-hours"
                    className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    Available Ride Time
                  </label>
                  <span className="text-sm font-extrabold text-orange-600 dark:text-orange-400">
                    {availableHours} hours
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {TIME_PRESETS.map((p) => (
                    <button
                      key={p.hours}
                      type="button"
                      onClick={() => setAvailableHours(p.hours)}
                      className={`rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
                        availableHours === p.hours
                          ? 'bg-orange-500 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <input
                  id="available-hours"
                  type="range"
                  min="1"
                  max="12"
                  step="0.5"
                  value={availableHours}
                  onChange={(e) => setAvailableHours(Number(e.target.value))}
                  className="mt-3 w-full accent-orange-500 cursor-pointer"
                />
              </div>

              <div>
                <label
                  htmlFor="start-time-input"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  Start Time
                </label>
                <input
                  id="start-time-input"
                  type="time"
                  value={startTimeStr}
                  onChange={(e) => setStartTimeStr(e.target.value)}
                  className="mt-2 h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Max Radius</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {formatDistance(maxDistanceKm, preferences.units)}
                  </span>
                </div>
                <input
                  type="range"
                  min="15"
                  max="80"
                  step="5"
                  value={maxDistanceKm}
                  onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                  aria-label="Maximum distance radius"
                  className="mt-1 w-full accent-orange-500 cursor-pointer"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-4 dark:border-slate-800">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={hideVisited}
                  onChange={(e) => setHideVisited(e.target.checked)}
                  className="h-4 w-4 rounded accent-orange-500"
                />
                <EyeOff className="h-4 w-4 text-slate-400" />
                <span>Show new places only (Hide visited)</span>
              </label>

              <button
                type="button"
                onClick={() => generatePlan()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Optimize Order
              </button>
            </div>
          </section>

          {/* Error + Retry */}
          {apiError && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <span>{apiError}</span>
              </div>
              <button
                type="button"
                onClick={() => generatePlan()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          )}

          {/* Summary Strip */}
          {!loading && itinerary && itinerary.stops.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-500/30 bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-transparent px-4 py-3.5">
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">Stops</span>
                  <strong className="font-display text-base text-slate-900 dark:text-white">
                    {itinerary.stops.length} spots
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">Distance</span>
                  <strong className="font-display text-base text-slate-900 dark:text-white">
                    {formatDistance(itinerary.totalDistanceKm, preferences.units)}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">Total Time</span>
                  <strong className="font-display text-base text-slate-900 dark:text-white">
                    {formatDuration(itinerary.totalMinutes)}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">Window</span>
                  <strong className="font-display text-base text-slate-900 dark:text-white">
                    {itinerary.startTimeLabel} → {itinerary.endTimeLabel}
                  </strong>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSavePlannedRoute}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
                >
                  <Bookmark className="h-4 w-4 text-orange-500" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenRoutes()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-bold text-white shadow-md shadow-orange-500/25 hover:bg-orange-600 cursor-pointer"
                >
                  <Navigation className="h-4 w-4" />
                  Compare Routes
                </button>
              </div>
            </div>
          )}

          {/* Edge case status banners */}
          {!loading && itinerary?.message && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500 mt-0.5" />
                <p>{itinerary.message}</p>
              </div>
              {itinerary.status === 'no_places' && (
                <button
                  type="button"
                  onClick={() => setMaxDistanceKm(Math.min(80, maxDistanceKm + 25))}
                  className="shrink-0 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-600 cursor-pointer"
                >
                  Widen Radius
                </button>
              )}
            </div>
          )}

          {/* Itinerary Cards */}
          {loading ? (
            <CardListSkeleton count={3} />
          ) : (
            <div className="space-y-3.5">
              {(itinerary?.stops || []).map((stop, idx) => {
                const isFav = favoriteIds.includes(stop.id);
                const placeUrl = `/place/${encodeURIComponent(stop.id)}?name=${encodeURIComponent(
                  stop.name
                )}&lat=${stop.lat}&lng=${stop.lng}&category=${encodeURIComponent(stop.category)}`;

                return (
                  <article
                    key={stop.id}
                    className={`rounded-3xl border p-4 transition-all ${
                      stop.isVisited
                        ? 'border-slate-200/80 bg-slate-100/70 opacity-85 dark:border-slate-800 dark:bg-slate-900/60'
                        : 'border-slate-200 bg-white shadow-sm hover:border-orange-500/40 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row gap-4">
                      <Link
                        to={placeUrl}
                        className="relative h-40 sm:h-32 sm:w-36 shrink-0 overflow-hidden rounded-2xl bg-slate-200 dark:bg-slate-800 block"
                      >
                        {stop.photo ? (
                          <img
                            src={stop.photo}
                            alt={stop.name}
                            loading="lazy"
                            className={`h-full w-full object-cover ${
                              stop.isVisited ? 'grayscale-[45%]' : ''
                            }`}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-orange-500/20 to-slate-800 text-xs font-bold text-slate-500">
                            {stop.category}
                          </div>
                        )}
                        <span
                          className={`absolute left-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold text-white shadow-md ${
                            stop.isVisited ? 'bg-slate-600' : 'bg-orange-500'
                          }`}
                        >
                          {stop.isVisited ? '✓' : stop.order}
                        </span>
                        <span className="absolute bottom-2 left-2 rounded-lg bg-slate-950/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                          {stop.category}
                        </span>
                      </Link>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={placeUrl}
                                className="font-display text-lg font-bold text-slate-900 hover:text-orange-600 dark:text-white dark:hover:text-orange-400"
                              >
                                {stop.name}
                              </Link>
                              {stop.isVisited && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3 w-3" /> Visited
                                </span>
                              )}
                              {!stop.isWithinHours && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold text-red-600 dark:text-red-400">
                                  Outside opening hours
                                </span>
                              )}
                              {stop.isAfterSunset && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                                  After sunset
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs font-semibold text-orange-600 dark:text-orange-400">
                              Arrive {stop.arrivalTimeLabel} → Depart {stop.departureTimeLabel} •
                              Best: {stop.bestTimeLabel}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleFavorite(stop.id)}
                            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
                          >
                            <Heart className={`h-4 w-4 ${isFav ? 'fill-red-500 text-red-500' : ''}`} />
                          </button>
                        </div>

                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                          {stop.description}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium dark:bg-slate-800">
                            <Navigation className="h-3.5 w-3.5 text-orange-500" />
                            {formatDistance(stop.legDistanceKm, preferences.units)} ({stop.legRideMin}m)
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium dark:bg-slate-800">
                            <Clock className="h-3.5 w-3.5 text-amber-500" />
                            ~{stop.suggestedDurationMin} min
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium dark:bg-slate-800">
                            Hours: {stop.openingHoursText}
                          </span>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => moveStop(idx, -1)}
                              disabled={idx === 0}
                              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                              aria-label={`Move ${stop.name} earlier`}
                            >
                              <ArrowUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveStop(idx, 1)}
                              disabled={idx === itinerary.stops.length - 1}
                              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                              aria-label={`Move ${stop.name} later`}
                            >
                              <ArrowDown className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeStop(stop.id)}
                              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-red-500 hover:bg-red-50 dark:border-slate-700 cursor-pointer"
                              aria-label={`Remove ${stop.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSuggestSpot(stop)}
                              className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 px-2.5 text-xs font-bold text-slate-700 hover:border-orange-500 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <Gift className="h-3.5 w-3.5 text-orange-500" />
                              Suggest
                            </button>
                            <button
                              type="button"
                              onClick={() => setVisitedModalSpot(stop)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {stop.isVisited ? 'Update Log' : 'Mark Visited'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenRoutes(stop)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-slate-800 cursor-pointer"
                            >
                              <Navigation className="h-3.5 w-3.5 text-orange-400" />
                              Routes
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}

              {availableToAdd.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAddStopPanel((v) => !v)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 py-3.5 text-sm font-bold text-slate-600 hover:border-orange-500 hover:text-orange-600 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    {showAddStopPanel
                      ? 'Hide extra spots'
                      : `Add another spot (${availableToAdd.length} from Overpass)`}
                  </button>

                  {showAddStopPanel && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {availableToAdd.slice(0, 8).map((spot) => (
                        <button
                          key={spot.id}
                          type="button"
                          onClick={() => addStop(spot)}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left hover:border-orange-500 dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                              {spot.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {spot.category} • {spot.bestTimeLabel}
                            </p>
                          </div>
                          <Plus className="h-5 w-5 shrink-0 text-orange-500" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Missed Nearby Panel — spots visited/recommended by followed riders near route */}
          {unaddedMissedNearby.length > 0 && (
            <section
              aria-label="Missed nearby recommendations"
              className="rounded-3xl border border-orange-500/30 bg-orange-500/5 p-5 dark:bg-orange-500/10"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="h-4 w-4 text-orange-500" />
                  Missed Nearby (Followed Riders&apos; Picks)
                </h2>
                <Link
                  to="/suggestions"
                  className="text-xs font-bold text-orange-600 dark:text-orange-400 hover:underline"
                >
                  Open Inbox →
                </Link>
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {unaddedMissedNearby.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {m.name}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {m.recommendedBy} • {formatDistance(m.distanceKm, preferences.units)} away
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addStop(m)}
                      className="shrink-0 rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Sticky Interactive Map */}
        <div className="lg:col-span-5">
          <div className="sticky-map-col lg:sticky lg:top-20 space-y-3">
            <RideMap
              center={[startLocation.lat, startLocation.lng]}
              startLocation={startLocation}
              userGpsLocation={userGpsLocation}
              stops={itinerary?.stops || []}
              routes={mapPreviewRoutes}
              className="h-[340px] sm:h-[420px] lg:h-[580px] w-full rounded-3xl"
            />
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-orange-500 inline-block" /> Planned stop
              </span>
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-slate-500 inline-block" /> Visited
              </span>
              <Link to="/nearby" className="font-bold text-orange-600 dark:text-orange-400 hover:underline">
                Nearby Essentials →
              </Link>
            </div>
          </div>
        </div>
      </div>
        </>
      )}

      {visitedModalSpot && (
        <VisitedModal
          spot={visitedModalSpot}
          onClose={() => setVisitedModalSpot(null)}
          onSaved={() => showToast(`Marked ${visitedModalSpot.name} as visited!`, 'success')}
        />
      )}

      {suggestSpot && (
        <SuggestToRiderModal
          itemType="place"
          itemData={suggestSpot}
          onClose={() => setSuggestSpot(null)}
        />
      )}
    </div>
  );
}

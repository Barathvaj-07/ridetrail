import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bike,
  Bookmark,
  Bot,
  Check,
  CheckCircle2,
  CloudRain,
  Coffee,
  Flag,
  Fuel,
  Gauge,
  LocateFixed,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Share2,
  SkipForward,
  Square,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import RideMap from './RideMap.jsx';
import { CardListSkeleton } from './Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { PRESET_LOCATIONS } from '../data/fallbackData.js';
import { apiRequest } from '../services/api.js';
import { reverseGeocode, searchLocations, searchNearbyEssentials } from '../services/placesService.js';
import { computeThreeRouteOptions } from '../services/routingService.js';
import { buildSoloRideSchedule, recalculateSoloSchedule } from '../services/soloRideEngine.js';
import { getWeatherForLocation } from '../services/weatherService.js';
import { formatDistance, formatDuration, haversineKm } from '../utils/geo.js';

const QUICK_DESTINATIONS = [
  { label: 'Kodaikanal Hill Station, TN', lat: 10.2381, lng: 77.4892 },
  { label: 'Munnar Tea Hills, KL', lat: 10.0889, lng: 77.0595 },
  { label: 'Ooty Nilgiris, TN', lat: 11.4102, lng: 76.695 },
  { label: 'Lonavala Rider Hub, MH', lat: 18.7546, lng: 73.4062 },
  { label: 'Bengaluru Nandi Hills, KA', lat: 13.3702, lng: 77.6835 },
];

export default function SoloRidePanel() {
  const navigate = useNavigate();
  const { isAuthenticated, preferences, saveRoute } = useAuth();
  const {
    startLocation,
    setStartLocation,
    userGpsLocation,
    setUserGpsLocation,
    startTimeStr,
    setStartTimeStr,
    showToast,
  } = useRide();

  // From & To state
  const [fromQuery, setFromQuery] = useState(startLocation.label);
  const [fromSuggestions, setFromSuggestions] = useState([]);
  const [toLocation, setToLocation] = useState(() => {
    const firstDifferent = PRESET_LOCATIONS.find(
      (p) => haversineKm(startLocation.lat, startLocation.lng, p.lat, p.lng) > 15
    );
    return firstDifferent || QUICK_DESTINATIONS[0];
  });
  const [toQuery, setToQuery] = useState('');
  const [toSuggestions, setToSuggestions] = useState([]);

  // Vehicle & riding preferences
  const [fuelRangeKm, setFuelRangeKm] = useState(preferences.fuelRangeKm || 320);
  const [breakIntervalMin, setBreakIntervalMin] = useState(90);
  const [selectedRouteId, setSelectedRouteId] = useState(
    preferences.preferScenic ? 'scenic' : 'shortest'
  );

  // Route, essentials & weather data
  const [routes, setRoutes] = useState([]);
  const [essentials, setEssentials] = useState([]);
  const [weather, setWeather] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Live GPS Tracker state
  const [tracking, setTracking] = useState(false);
  const [liveStats, setLiveStats] = useState({ speedKmh: 0, lastUpdated: null });
  const watchIdRef = useRef(null);

  // AI Ride Co-Pilot + Voice state
  const [copilotInput, setCopilotInput] = useState('');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotHistory, setCopilotHistory] = useState([
    {
      role: 'assistant',
      text: 'Solo Co-Pilot ready. Ask me about fuel range, snack stops, rain ahead, or say "confirm" to check off a stop.',
      suggestedAction: { type: 'none' },
    },
  ]);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [listening, setListening] = useState(false);

  const searchTimerRef = useRef(null);

  useEffect(() => {
    setFromQuery(startLocation.label);
  }, [startLocation.label]);

  useEffect(() => {
    setToQuery(toLocation.label);
  }, [toLocation.label]);

  // Compute routes + weather fast first, then enrich fuel/snack stops with midpoint Overpass essentials asynchronously
  const computeSoloPlan = async () => {
    if (!startLocation?.lat || !toLocation?.lat) return;
    setLoading(true);
    setError('');
    try {
      const midLat = (startLocation.lat + toLocation.lat) / 2;
      const midLng = (startLocation.lng + toLocation.lng) / 2;

      const [routeRes, weatherRes] = await Promise.all([
        computeThreeRouteOptions([startLocation, toLocation]),
        getWeatherForLocation(toLocation.lat, toLocation.lng).catch(() => null),
      ]);

      setRoutes(routeRes.routes || []);
      setWeather(weatherRes);
      setLoading(false);

      // Enrich pit-stops with real fuel/food places without blocking route render
      searchNearbyEssentials(midLat, midLng, 30)
        .then((essRes) => setEssentials(essRes.essentials || []))
        .catch(() => {});
    } catch (err) {
      setError(err.message || 'Could not compute solo ride route.');
      setLoading(false);
    }
  };

  useEffect(() => {
    computeSoloPlan();
  }, [startLocation.lat, startLocation.lng, toLocation.lat, toLocation.lng]);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) || routes[0] || null,
    [routes, selectedRouteId]
  );

  // Build vehicle-aware fuel & snack schedule whenever route or bike params change
  useEffect(() => {
    if (!selectedRoute) return;
    const built = buildSoloRideSchedule({
      from: startLocation,
      to: toLocation,
      route: selectedRoute,
      bikeType: preferences.bikeType,
      fuelRangeKm,
      breakIntervalMin,
      startTimeStr,
      essentials,
    });
    setSchedule(built);
  }, [
    selectedRoute,
    fuelRangeKm,
    breakIntervalMin,
    startTimeStr,
    essentials,
    preferences.bikeType,
  ]);

  // Clean up GPS watchPosition on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const handleDebouncedSearch = (val, setter) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (val.trim().length < 2) {
      setter([]);
      return;
    }
    searchTimerRef.current = setTimeout(async () => {
      try {
        const res = await searchLocations(val);
        setter(res);
      } catch {
        setter([]);
      }
    }, 300);
  };

  const handleUseGpsOrigin = () => {
    if (!navigator.geolocation) {
      showToast('GPS not supported on this browser.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserGpsLocation({ lat, lng, accuracy: pos.coords.accuracy });
        let label = `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
        try {
          label = await reverseGeocode(lat, lng);
        } catch {
          // Keep coords
        }
        setStartLocation({ lat, lng, label: `${label} (GPS)` });
        showToast(`From set to ${label}`, 'success');
      },
      () => showToast('Location permission denied. Search manually.', 'error'),
      { timeout: 6000, enableHighAccuracy: true }
    );
  };

  // Live GPS Tracker toggle
  const toggleLiveTracker = () => {
    if (tracking) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setTracking(false);
      showToast('Live GPS tracker paused.', 'info');
      return;
    }

    if (!navigator.geolocation) {
      showToast('Geolocation is unavailable in this browser.', 'error');
      return;
    }

    setTracking(true);
    showToast('Live GPS tracker active — updating location continuously!', 'success');

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        setUserGpsLocation({ lat: latitude, lng: longitude, accuracy });
        setLiveStats({
          speedKmh: speed != null ? Math.round(speed * 3.6) : 0,
          lastUpdated: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        });
      },
      (err) => {
        showToast(`GPS tracker error: ${err.message}`, 'error');
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
  };

  const remainingKm = useMemo(() => {
    if (userGpsLocation?.lat && toLocation?.lat) {
      return Math.round(
        haversineKm(userGpsLocation.lat, userGpsLocation.lng, toLocation.lat, toLocation.lng) *
          1.22 *
          10
      ) / 10;
    }
    return selectedRoute?.distanceKm || 0;
  }, [userGpsLocation, toLocation, selectedRoute]);

  const mutateStops = (updaterFn) => {
    if (!schedule || !selectedRoute) return;
    const nextStops = updaterFn(schedule.stops);
    const updated = recalculateSoloSchedule(nextStops, selectedRoute, startTimeStr, toLocation);
    setSchedule(updated);
  };

  const confirmStop = (stopId) => {
    mutateStops((list) =>
      list.map((s) => (s.id === stopId ? { ...s, confirmed: true, skipped: false } : s))
    );
    showToast('Stop confirmed!', 'success');
  };

  const skipStop = (stopId) => {
    mutateStops((list) =>
      list.map((s) => (s.id === stopId ? { ...s, skipped: true, confirmed: false } : s))
    );
    showToast('Stop skipped — ETA updated', 'info');
  };

  const insertExtraStop = (type) => {
    if (!selectedRoute) return;
    const midKm = Math.round((selectedRoute.distanceKm / 2) * 10) / 10;
    const coords = selectedRoute.coordinates || [];
    const midPt = coords.length
      ? {
          lat: coords[Math.floor(coords.length / 2)][0],
          lng: coords[Math.floor(coords.length / 2)][1],
        }
      : startLocation;

    const newStop = {
      id: `solo-${type}-${Date.now()}`,
      type,
      kmMark: midKm,
      name: type === 'fuel' ? `Extra Fuel Pit-Stop (~${midKm} km)` : `Extra Chai & Snack Break`,
      subtitle: 'Added during ongoing route',
      lat: midPt.lat,
      lng: midPt.lng,
      durationMin: type === 'fuel' ? 12 : 20,
      confirmed: false,
      skipped: false,
    };

    mutateStops((list) => [...list, newStop].sort((a, b) => a.kmMark - b.kmMark));
    showToast(`Added ${type} stop to ongoing route`, 'success');
  };

  const speakText = (text) => {
    if (!voiceEnabled || typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.03;
    window.speechSynthesis.speak(utter);
  };

  const askCopilot = async (questionText) => {
    const q = questionText.trim();
    if (!q) return;
    setCopilotHistory((prev) => [...prev, { role: 'user', text: q }]);
    setCopilotInput('');
    setCopilotLoading(true);
    try {
      const res = await apiRequest('/ai/copilot', {
        method: 'POST',
        body: JSON.stringify({
          message: q,
          routeContext: {
            fromLabel: startLocation.label,
            toLabel: toLocation.label,
            bikeType: preferences.bikeType,
            fuelRangeKm,
            distanceKm: selectedRoute?.distanceKm || 0,
            remainingKm,
            durationMin: schedule?.totalDurationMin || 0,
            speedKmh: liveStats.speedKmh,
            stops: schedule?.stops || [],
            weather: weather
              ? {
                  condition: weather.current?.condition,
                  temperatureC: weather.current?.temperatureC,
                  maxRainProbNext12h: weather.maxRainProbNext12h,
                }
              : null,
            sunsetLabel: schedule?.sunsetLabel,
          },
        }),
      });
      setCopilotHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          suggestedAction: res.suggestedAction || { type: 'none' },
          provider: res.provider,
        },
      ]);
      speakText(res.reply);
    } catch (err) {
      setCopilotHistory((prev) => [
        ...prev,
        { role: 'assistant', text: err.message, suggestedAction: { type: 'none' } },
      ]);
    } finally {
      setCopilotLoading(false);
    }
  };

  const executeCopilotAction = (action) => {
    if (!action || action.type === 'none') return;
    if (action.type === 'confirm_stop' && action.stopId) confirmStop(action.stopId);
    else if (action.type === 'skip_stop' && action.stopId) skipStop(action.stopId);
    else if (action.type === 'add_fuel') insertExtraStop('fuel');
    else if (action.type === 'add_snack') insertExtraStop('snack');
    else if (action.type === 'emergency_mechanic') navigate('/nearby?emergency=1');
  };

  const startVoiceCommand = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Voice recognition is not supported in this browser (try Chrome/Edge).', 'error');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    rec.onresult = (evt) => {
      const transcript = evt.results?.[0]?.[0]?.transcript;
      if (transcript) askCopilot(transcript);
    };
    rec.onerror = () => {
      setListening(false);
      showToast('Could not hear voice command. Try again.', 'error');
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleSaveSoloRide = async () => {
    if (!selectedRoute) return;
    if (!isAuthenticated) {
      showToast('Sign in to log completed solo rides to My Rides.', 'info');
      navigate('/login');
      return;
    }
    try {
      await saveRoute({
        name: `Solo: ${startLocation.label.split(',')[0]} → ${toLocation.label.split(',')[0]}`,
        routeType: selectedRoute.id,
        distanceKm: selectedRoute.distanceKm,
        durationMin: schedule?.totalDurationMin || selectedRoute.durationMin,
        startLabel: startLocation.label,
        stops: (schedule?.stops || []).filter((s) => !s.skipped).map((s) => s.name),
        roadQuality: selectedRoute.roadQuality,
        scenicRating: selectedRoute.scenicRating,
        completed: tracking || Boolean(schedule?.stops?.some((s) => s.confirmed)),
      });
      showToast('Solo ride saved to My Rides!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleShareLivePin = async () => {
    const pin = userGpsLocation || startLocation;
    const text = `Live Solo Ride Pin: https://maps.google.com/?q=${pin.lat.toFixed(
      5
    )},${pin.lng.toFixed(5)} (heading to ${toLocation.label})`;

    if (isAuthenticated) {
      try {
        const chatsRes = await apiRequest('/chats');
        const firstChat = chatsRes.chats?.[0];
        if (firstChat) {
          await apiRequest(`/chats/${firstChat.id}/messages`, {
            method: 'POST',
            body: JSON.stringify({
              type: 'location',
              text: `Live Solo Ride Pin → ${toLocation.label.split(',')[0]}`,
              payload: { lat: pin.lat, lng: pin.lng, label: 'Live Solo Tracker' },
            }),
          });
          showToast('Live GPS pin shared to your latest rider chat!', 'success');
          return;
        }
      } catch {
        // Fall through to clipboard
      }
    }

    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      showToast('Live GPS pin link copied to clipboard!', 'success');
    }
  };

  // Map markers from solo schedule
  const mapStops = useMemo(() => {
    if (!schedule?.stops) return [];
    return schedule.stops
      .filter((s) => !s.skipped)
      .map((s) => ({
        id: s.id,
        name: s.name,
        lat: s.lat,
        lng: s.lng,
        order: s.order,
        isVisited: s.confirmed,
        arrivalTimeLabel: `${s.arrivalTimeLabel} (${s.kmMark} km)`,
      }));
  }, [schedule]);

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-12">
      {/* Left Column: From/To + Vehicle Controls + Pit-Stop List + AI Co-Pilot */}
      <div className="space-y-5 lg:col-span-7">
        {/* Route & Vehicle Config Card */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {/* From Input */}
            <div className="relative">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                From (Origin)
              </label>
              <div className="mt-1.5 flex gap-1.5">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={fromQuery}
                    onChange={(e) => {
                      setFromQuery(e.target.value);
                      handleDebouncedSearch(e.target.value, setFromSuggestions);
                    }}
                    placeholder="Start city or GPS..."
                    className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm font-medium text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleUseGpsOrigin}
                  className="inline-flex h-11 items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white dark:bg-orange-500 cursor-pointer"
                  title="Use GPS"
                >
                  <LocateFixed className="h-4 w-4" />
                </button>
              </div>
              {fromSuggestions.length > 0 && (
                <ul className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  {fromSuggestions.map((loc) => (
                    <li key={`${loc.label}-${loc.lat}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setStartLocation(loc);
                          setFromSuggestions([]);
                        }}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-orange-500/10 cursor-pointer"
                      >
                        {loc.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* To Input */}
            <div className="relative">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                To (Destination)
              </label>
              <div className="mt-1.5 relative">
                <Flag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-orange-500" />
                <input
                  type="text"
                  value={toQuery}
                  onChange={(e) => {
                    setToQuery(e.target.value);
                    handleDebouncedSearch(e.target.value, setToSuggestions);
                  }}
                  placeholder="Enter destination city..."
                  className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm font-medium text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              {toSuggestions.length > 0 && (
                <ul className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  {toSuggestions.map((loc) => (
                    <li key={`${loc.label}-${loc.lat}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setToLocation(loc);
                          setToSuggestions([]);
                        }}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-orange-500/10 cursor-pointer"
                      >
                        {loc.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Quick Destination Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400 mr-1">Quick To:</span>
            {QUICK_DESTINATIONS.map((dest) => (
              <button
                key={dest.label}
                type="button"
                onClick={() => setToLocation(dest)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  toLocation.label === dest.label
                    ? 'bg-orange-500 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {dest.label.split(',')[0]}
              </button>
            ))}
          </div>

          {/* Vehicle & Riding Break Controls */}
          <div className="grid gap-3 sm:grid-cols-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              <span className="flex items-center gap-1 text-[11px] font-bold uppercase text-slate-500">
                <Bike className="h-3.5 w-3.5 text-orange-500" /> Bike Tank Range
              </span>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="range"
                  min="120"
                  max="550"
                  step="20"
                  value={fuelRangeKm}
                  onChange={(e) => setFuelRangeKm(Number(e.target.value))}
                  className="w-full accent-orange-500 cursor-pointer"
                />
                <span className="text-xs font-extrabold text-orange-600 dark:text-orange-400 shrink-0">
                  {fuelRangeKm} km
                </span>
              </div>
              <p className="text-[10px] text-slate-400 truncate">{preferences.bikeType}</p>
            </div>

            <div>
              <span className="flex items-center gap-1 text-[11px] font-bold uppercase text-slate-500">
                <Coffee className="h-3.5 w-3.5 text-amber-500" /> Snack / Rest Every
              </span>
              <select
                value={breakIntervalMin}
                onChange={(e) => setBreakIntervalMin(Number(e.target.value))}
                className="mt-1 h-9 w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
              >
                <option value={60}>60 min (Relaxed)</option>
                <option value={90}>90 min (Standard)</option>
                <option value={120}>120 min (Endurance)</option>
                <option value={180}>180 min (Iron Butt)</option>
              </select>
            </div>

            <div>
              <span className="block text-[11px] font-bold uppercase text-slate-500">
                Departure Time
              </span>
              <input
                type="time"
                value={startTimeStr}
                onChange={(e) => setStartTimeStr(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
        </section>

        {/* Live GPS Tracker Bar */}
        <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                  tracking
                    ? 'bg-emerald-500/20 text-emerald-500'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                }`}
              >
                <Radio className={`h-5 w-5 ${tracking ? 'animate-pulse' : ''}`} />
              </span>
              <div>
                <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                  {tracking ? 'Live GPS Tracker Active' : 'Live Ride GPS Tracker'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tracking
                    ? `${formatDistance(remainingKm, preferences.units)} left • ${
                        liveStats.speedKmh
                      } km/h ${liveStats.lastUpdated ? `• Updated ${liveStats.lastUpdated}` : ''}`
                    : 'Tracks your live position, speed, and countdown to next fuel/snack stop.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveSoloRide}
                disabled={!selectedRoute}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Bookmark className="h-3.5 w-3.5 text-orange-500" />
                Save Ride
              </button>
              <button
                type="button"
                onClick={handleShareLivePin}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5 text-orange-500" />
                Share Pin
              </button>
              <button
                type="button"
                onClick={toggleLiveTracker}
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold text-white cursor-pointer ${
                  tracking
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {tracking ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-white" /> Stop Tracker
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-white" /> Start Live Tracker
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Route Variant Pills & Summary */}
        {error ? (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 flex items-center justify-between text-xs text-red-700 dark:text-red-300">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> {error}
            </span>
            <button
              type="button"
              onClick={computeSoloPlan}
              className="rounded-xl bg-red-600 px-3 py-1.5 font-bold text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 inline mr-1" /> Retry
            </button>
          </div>
        ) : loading ? (
          <CardListSkeleton count={3} />
        ) : (
          <>
            {routes.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {routes.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRouteId(r.id)}
                    className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                      r.id === selectedRouteId
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <span className="block text-[11px] font-bold uppercase text-orange-600 dark:text-orange-400">
                      {r.id}
                    </span>
                    <strong className="block font-display text-sm sm:text-base text-slate-900 dark:text-white">
                      {formatDistance(r.distanceKm, preferences.units)}
                    </strong>
                    <span className="text-xs text-slate-500">{formatDuration(r.durationMin)}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Summary & Weather/Sunset */}
            {schedule && (
              <div className="rounded-2xl border border-orange-500/30 bg-orange-500/5 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap gap-4">
                  <span>
                    Depart <strong>{schedule.startTimeLabel}</strong> → ETA{' '}
                    <strong className="text-orange-600 dark:text-orange-400">
                      {schedule.etaLabel}
                    </strong>
                  </span>
                  <span>
                    Total: <strong>{formatDuration(schedule.totalDurationMin)}</strong> (
                    {schedule.totalBreakMin}m breaks)
                  </span>
                  {weather?.current && (
                    <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold">
                      <CloudRain className="h-3.5 w-3.5" />
                      {weather.current.temperatureC}°C {weather.current.condition}
                    </span>
                  )}
                </div>

                {schedule.afterSunsetWarning && (
                  <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                    <Sunset className="h-3.5 w-3.5" /> Arrives after sunset ({schedule.sunsetLabel})
                  </span>
                )}
              </div>
            )}

            {/* Pit-Stop Timeline */}
            {schedule?.stops && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Route Pit-Stops & Meal Schedule
                  </h3>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => insertExtraStop('fuel')}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold hover:border-orange-500 dark:border-slate-700 dark:bg-slate-900 cursor-pointer"
                    >
                      <Plus className="h-3 w-3 text-emerald-500" /> Fuel
                    </button>
                    <button
                      type="button"
                      onClick={() => insertExtraStop('snack')}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold hover:border-orange-500 dark:border-slate-700 dark:bg-slate-900 cursor-pointer"
                    >
                      <Plus className="h-3 w-3 text-amber-500" /> Snack
                    </button>
                  </div>
                </div>

                {schedule.stops.map((st) => {
                  const Icon =
                    st.type === 'fuel' ? Fuel : st.type === 'snack' ? Coffee : Flag;
                  const badgeColor =
                    st.type === 'fuel'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : st.type === 'snack'
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-orange-500/15 text-orange-600 dark:text-orange-400';

                  return (
                    <article
                      key={st.id}
                      className={`rounded-2xl border p-3.5 transition ${
                        st.skipped
                          ? 'border-slate-200/60 bg-slate-100/50 opacity-50 dark:border-slate-800 dark:bg-slate-900/40'
                          : st.confirmed
                          ? 'border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-500/10'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${badgeColor}`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                                {st.name}
                              </h4>
                              {st.confirmed && (
                                <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
                                  ✓ Confirmed
                                </span>
                              )}
                              {st.skipped && (
                                <span className="text-[10px] font-bold text-slate-400">
                                  Skipped
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-orange-600 dark:text-orange-400 font-semibold">
                              {st.arrivalTimeLabel}
                              {st.durationMin > 0 ? ` → ${st.departureTimeLabel} (${st.durationMin}m)` : ''} •{' '}
                              {formatDistance(st.kmMark, preferences.units)} mark
                            </p>
                            {st.subtitle && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {st.subtitle}
                              </p>
                            )}
                          </div>
                        </div>

                        {!st.skipped && !st.confirmed && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => confirmStop(st.id)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              <Check className="h-3 w-3" /> Confirm
                            </button>
                            {st.type !== 'destination' && (
                              <button
                                type="button"
                                onClick={() => skipStop(st.id)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-bold text-slate-500 hover:bg-slate-100 dark:border-slate-700 cursor-pointer"
                                title="Skip stop"
                              >
                                <SkipForward className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}

        {/* AI Ride Co-Pilot with Voice Support */}
        <section
          aria-label="AI Ride Co-Pilot"
          className="rounded-3xl border border-orange-500/30 bg-white p-5 shadow-sm dark:border-orange-500/25 dark:bg-slate-900 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/15 text-orange-500">
                <Bot className="h-4 w-4" />
              </span>
              <div>
                <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                  AI Ride Co-Pilot (Voice & Route Confirmations)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ask anything mid-ride or confirm/skip fuel & snack stops hands-free.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setVoiceEnabled((v) => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold cursor-pointer ${
                voiceEnabled
                  ? 'border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400'
                  : 'border-slate-200 text-slate-400 dark:border-slate-700'
              }`}
              title="Toggle voice readback"
            >
              {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {voiceEnabled ? 'Voice On' : 'Muted'}
            </button>
          </div>

          {/* Conversation Messages */}
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-2xl bg-slate-50 p-3 dark:bg-slate-950/70">
            {copilotHistory.map((msg, i) => (
              <div
                key={i}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-orange-500 text-white font-medium'
                      : 'bg-white border border-slate-200 text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.suggestedAction && msg.suggestedAction.type !== 'none' && (
                    <button
                      type="button"
                      onClick={() => executeCopilotAction(msg.suggestedAction)}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {msg.suggestedAction.label || 'Confirm Action'}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {copilotLoading && (
              <p className="text-[11px] text-orange-500 font-semibold animate-pulse">
                Co-Pilot checking route telemetry...
              </p>
            )}
          </div>

          {/* Quick Rider Chips */}
          <div className="flex flex-wrap gap-1.5">
            {[
              'Am I good on fuel?',
              'When is my next snack stop?',
              'Check rain & sunset',
              'Confirm next stop',
              'Find nearest mechanic',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => askCopilot(prompt)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input + Voice Mic */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              askCopilot(copilotInput);
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={startVoiceCommand}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition cursor-pointer ${
                listening
                  ? 'border-red-500 bg-red-500 text-white animate-pulse'
                  : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
              }`}
              aria-label="Speak voice command"
              title="Tap to speak"
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4 text-orange-500" />}
            </button>
            <input
              type="text"
              value={copilotInput}
              onChange={(e) => setCopilotInput(e.target.value)}
              placeholder={listening ? 'Listening...' : 'Ask Co-Pilot or say "Add fuel stop"...'}
              className="h-11 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={copilotLoading || !copilotInput.trim()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
              aria-label="Send to Co-Pilot"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </div>

      {/* Right Column: Sticky Live Map */}
      <div className="lg:col-span-5">
        <div className="sticky-map-col lg:sticky lg:top-20 space-y-3">
          <RideMap
            center={[startLocation.lat, startLocation.lng]}
            startLocation={startLocation}
            userGpsLocation={userGpsLocation}
            stops={mapStops}
            routes={routes}
            selectedRouteId={selectedRouteId}
            className="h-[340px] sm:h-[420px] lg:h-[580px] w-full rounded-3xl"
          />
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <span className="flex items-center gap-1.5">
              <Gauge className="h-3.5 w-3.5 text-orange-500" />
              {tracking ? 'Live GPS pin active' : 'Tracker standby'}
            </span>
            <span className="font-semibold">
              {selectedRoute ? `${formatDistance(selectedRoute.distanceKm, preferences.units)}` : ''}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

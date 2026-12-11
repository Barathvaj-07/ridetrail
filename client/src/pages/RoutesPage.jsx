import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Fuel,
  Gauge,
  Gift,
  Navigation,
  Play,
  RefreshCw,
  Route,
  Sparkles,
  Square,
  Star,
  WifiOff,
  Wrench,
} from 'lucide-react';
import RideMap from '../components/RideMap.jsx';
import VisitedModal from '../components/VisitedModal.jsx';
import SuggestToRiderModal from '../components/SuggestToRiderModal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { computeThreeRouteOptions } from '../services/routingService.js';
import { formatDistance, formatDuration } from '../utils/geo.js';

export default function RoutesPage() {
  const { isAuthenticated, preferences, saveRoute } = useAuth();
  const { startLocation, userGpsLocation, itinerary, activeRouteTarget, showToast } = useRide();

  const [routes, setRoutes] = useState([]);
  const [provider, setProvider] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState('scenic');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [offlineBanner, setOfflineBanner] = useState(false);
  const [rideActive, setRideActive] = useState(false);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [checkInSpot, setCheckInSpot] = useState(null);
  const [suggestRouteModal, setSuggestRouteModal] = useState(false);

  const waypoints = useMemo(() => {
    if (activeRouteTarget?.waypoints?.length >= 2) {
      return activeRouteTarget.waypoints;
    }
    if (itinerary?.stops?.length >= 1) {
      return [startLocation, ...itinerary.stops];
    }
    // Default nearby hill point offset from start if user navigated straight to /routes
    return [
      startLocation,
      {
        id: 'target-ridge',
        name: `${startLocation.label.split(',')[0]} Scenic Ridge`,
        lat: startLocation.lat - 0.045,
        lng: startLocation.lng + 0.055,
      },
    ];
  }, [activeRouteTarget, itinerary, startLocation]);

  const routeHeading =
    activeRouteTarget?.title ||
    (itinerary?.stops?.length
      ? `${itinerary.stops.length}-Stop Sightseeing Loop`
      : `Scenic Loop from ${startLocation.label.split(',')[0]}`);

  const loadRoutes = () => {
    setLoading(true);
    setError('');
    setOfflineBanner(false);
    computeThreeRouteOptions(waypoints)
      .then((res) => {
        setRoutes(res.routes || []);
        setProvider(res.provider || 'osrm');
        setOfflineBanner(Boolean(res.offlineCached));
        setSelectedRouteId(preferences.preferScenic ? 'scenic' : 'shortest');
      })
      .catch((err) => {
        setError(err.message || 'Could not compute routes.');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    loadRoutes();
  }, [waypoints, preferences.preferScenic]);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) || routes[0] || null,
    [routes, selectedRouteId]
  );

  const destinationSpots = waypoints.slice(1).filter((w) => w.name);

  const handleFinishRide = async () => {
    setRideActive(false);
    if (!selectedRoute) return;
    if (!isAuthenticated) {
      showToast('Ride ended! Sign in to save completed rides & km stats.', 'info');
      return;
    }
    try {
      await saveRoute({
        name: `${routeHeading} (${selectedRoute.title})`,
        routeType: selectedRoute.id,
        distanceKm: selectedRoute.distanceKm,
        durationMin: selectedRoute.durationMin,
        startLabel: startLocation.label,
        stops: destinationSpots.map((s) => s.name),
        roadQuality: selectedRoute.roadQuality,
        scenicRating: selectedRoute.scenicRating,
        completed: true,
      });
      showToast('Ride completed and logged to My Rides!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
            <Route className="h-3.5 w-3.5" /> Live Routing ({provider || 'OSRM / ORS'})
          </span>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {routeHeading}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedRoute && (
            <button
              type="button"
              onClick={() => setSuggestRouteModal(true)}
              className="inline-flex h-11 items-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
            >
              <Gift className="h-4 w-4 text-orange-500" />
              Suggest Route
            </button>
          )}
          {!rideActive ? (
            <button
              type="button"
              onClick={() => {
                setRideActive(true);
                setCurrentStepIdx(0);
                showToast('Start Ride HUD active — ride safe!', 'success');
              }}
              disabled={!selectedRoute}
              className="inline-flex h-11 items-center gap-2 rounded-2xl bg-orange-500 px-5 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-white" />
              Start Ride Mode
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinishRide}
              className="inline-flex h-11 items-center gap-2 rounded-2xl bg-emerald-600 px-5 text-sm font-extrabold text-white shadow-lg hover:bg-emerald-700 cursor-pointer"
            >
              <Square className="h-4 w-4 fill-white" />
              Finish & Log Ride
            </button>
          )}
        </div>
      </div>

      {offlineBanner && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <WifiOff className="h-5 w-5 shrink-0 text-amber-500" />
          <span>Showing cached road geometry from your previous request.</span>
        </div>
      )}

      {error && (
        <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadRoutes}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry Routing
          </button>
        </div>
      )}

      {rideActive && selectedRoute && (
        <section
          aria-label="Active Ride HUD"
          className="mt-5 rounded-3xl border-2 border-orange-500 bg-slate-950 p-5 text-white shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="h-3 w-3 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-xs font-extrabold uppercase tracking-widest text-orange-400">
                Live Navigation • {selectedRoute.title}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-3 py-1 font-semibold">
                <Gauge className="h-3.5 w-3.5 text-orange-400" />
                Tank Range: {formatDistance(preferences.fuelRangeKm, preferences.units)}
              </span>
              <Link
                to="/nearby?emergency=1"
                className="inline-flex items-center gap-1 rounded-full bg-red-600 px-3 py-1 font-bold text-white hover:bg-red-700"
              >
                <Wrench className="h-3.5 w-3.5" /> SOS Mechanic
              </Link>
            </div>
          </div>

          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-slate-900 p-4 border border-slate-800">
            <div>
              <span className="text-xs text-slate-400">
                Step {currentStepIdx + 1} of {selectedRoute.steps.length}
              </span>
              <p className="mt-1 font-display text-xl font-bold text-white">
                {selectedRoute.steps[currentStepIdx]?.instruction || 'Follow highlighted route'}
              </p>
              <p className="text-xs text-orange-400 mt-0.5">
                {selectedRoute.steps[currentStepIdx]?.road} •{' '}
                {formatDistance(
                  selectedRoute.steps[currentStepIdx]?.distanceKm || 0,
                  preferences.units
                )}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCurrentStepIdx((i) => Math.max(0, i - 1))}
                disabled={currentStepIdx === 0}
                className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() =>
                  setCurrentStepIdx((i) => Math.min(selectedRoute.steps.length - 1, i + 1))
                }
                disabled={currentStepIdx >= selectedRoute.steps.length - 1}
                className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
              >
                Next Turn
              </button>
            </div>
          </div>

          {destinationSpots.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
              <span>Arriving near a stop? Auto-suggest check-in:</span>
              <div className="flex flex-wrap gap-2">
                {destinationSpots.map((sp) => (
                  <button
                    key={sp.id || sp.name}
                    type="button"
                    onClick={() => setCheckInSpot(sp)}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/20 px-3 py-1.5 font-bold text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Check in: {sp.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 3 Route Cards */}
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {loading
          ? [1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-52 animate-pulse rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              />
            ))
          : routes.map((route) => {
              const selected = route.id === selectedRouteId;
              const lowFuelWarning = route.distanceKm > preferences.fuelRangeKm * 0.85;
              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => {
                    setSelectedRouteId(route.id);
                    setCurrentStepIdx(0);
                  }}
                  className={`flex flex-col justify-between rounded-3xl border p-5 text-left transition cursor-pointer ${
                    selected
                      ? 'border-orange-500 bg-white ring-2 ring-orange-500/25 shadow-lg dark:bg-slate-900'
                      : 'border-slate-200 bg-white/80 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white"
                        style={{ backgroundColor: route.color }}
                      >
                        <Sparkles className="h-3 w-3" /> {route.badge}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-500">
                        <Star className="h-3.5 w-3.5 fill-amber-400" /> {route.scenicRating}/5
                      </span>
                    </div>

                    <h2 className="mt-3 font-display text-xl font-extrabold text-slate-900 dark:text-white">
                      {route.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{route.tagline}</p>

                    <div className="mt-4 flex items-baseline gap-3">
                      <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                        {formatDistance(route.distanceKm, preferences.units)}
                      </span>
                      <span className="text-sm font-semibold text-orange-600 dark:text-orange-400">
                        {formatDuration(route.durationMin)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                    <div className="flex justify-between">
                      <span>Road quality</span>
                      <strong className="text-slate-900 dark:text-white">{route.roadQuality}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Traffic</span>
                      <strong className="text-slate-900 dark:text-white">{route.traffic}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Fuel stops / Attractions</span>
                      <strong className="text-slate-900 dark:text-white">
                        {route.fuelStops} fuel • {route.attractionsCount} spots
                      </strong>
                    </div>
                    {lowFuelWarning && (
                      <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-2.5 py-1.5 font-semibold text-amber-700 dark:text-amber-300">
                        <Fuel className="h-3.5 w-3.5 shrink-0" />
                        Near your {formatDistance(preferences.fuelRangeKm, preferences.units)} tank range
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
      </div>

      {/* Map + Turn-by-Turn */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RideMap
            center={[startLocation.lat, startLocation.lng]}
            startLocation={startLocation}
            userGpsLocation={userGpsLocation}
            stops={destinationSpots}
            routes={routes}
            selectedRouteId={selectedRouteId}
            className="h-[360px] sm:h-[440px] lg:h-[520px] w-full rounded-3xl"
          />
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Navigation className="h-4 w-4 text-orange-500" />
                Turn-by-Turn Directions
              </h3>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {selectedRoute?.steps?.length || 0} steps
              </span>
            </div>

            <ol className="mt-4 max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
              {(selectedRoute?.steps || []).map((step, i) => {
                const isCurrent = rideActive && i === currentStepIdx;
                return (
                  <li
                    key={`${step.instruction}-${i}`}
                    onClick={() => rideActive && setCurrentStepIdx(i)}
                    className={`flex items-start gap-3 rounded-2xl border p-3 text-sm transition ${
                      isCurrent
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isCurrent
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {i === (selectedRoute?.steps?.length || 1) - 1 ? (
                        <Flag className="h-3 w-3" />
                      ) : (
                        i + 1
                      )}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {step.instruction}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {step.road} • {formatDistance(step.distanceKm, preferences.units)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>

      {checkInSpot && (
        <VisitedModal
          spot={checkInSpot}
          onClose={() => setCheckInSpot(null)}
          onSaved={() => showToast(`Checked in at ${checkInSpot.name}!`, 'success')}
        />
      )}

      {suggestRouteModal && selectedRoute && (
        <SuggestToRiderModal
          itemType="route"
          itemData={{
            name: `${routeHeading} (${selectedRoute.title})`,
            distanceKm: selectedRoute.distanceKm,
            durationMin: selectedRoute.durationMin,
            routeType: selectedRoute.id,
            stops: destinationSpots.map((s) => s.name),
          }}
          onClose={() => setSuggestRouteModal(false)}
        />
      )}
    </div>
  );
}

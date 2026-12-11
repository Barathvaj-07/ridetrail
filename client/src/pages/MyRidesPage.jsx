import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Heart,
  MapPin,
  Navigation,
  Route,
  Star,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import RideMap from '../components/RideMap.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { formatDistance, formatDuration } from '../utils/geo.js';

/**
 * Clean responsive SVG bar chart for monthly/recent ride distance, themed for light & dark modes.
 */
function DistanceBarChart({ routes, units }) {
  const data =
    routes.length > 0
      ? routes.slice(0, 6).reverse()
      : [
          { id: 's1', name: 'Sample Loop 1', distanceKm: 54 },
          { id: 's2', name: 'Sample Loop 2', distanceKm: 92 },
          { id: 's3', name: 'Sample Loop 3', distanceKm: 134 },
        ];

  const maxKm = Math.max(...data.map((d) => Number(d.distanceKm) || 10), 40);

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-orange-500" />
          Ride Distance Breakdown
        </h2>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Recent {data.length} rides
        </span>
      </div>

      <div className="mt-5 flex items-end gap-3 h-40 pt-4">
        {data.map((r) => {
          const pct = Math.max(12, Math.round(((Number(r.distanceKm) || 0) / maxKm) * 100));
          return (
            <div key={r.id} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                {formatDistance(r.distanceKm, units)}
              </span>
              <div className="w-full max-w-[44px] flex-1 flex items-end">
                <div
                  style={{ height: `${pct}%` }}
                  className="w-full rounded-t-xl bg-gradient-to-t from-orange-600 to-amber-400 transition-all duration-500"
                  title={`${r.name}: ${formatDistance(r.distanceKm, units)}`}
                />
              </div>
              <span className="w-full truncate text-center text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {r.name.split(' ')[0]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function MyRidesPage() {
  const {
    user,
    isAuthenticated,
    preferences,
    visitedIds,
    favoriteIds,
    removeVisitedPlace,
    deleteSavedRoute,
    login,
  } = useAuth();
  const { showToast } = useRide();
  const [activeTab, setActiveTab] = useState('visited');
  const [demoLoading, setDemoLoading] = useState(false);

  const handleDemoLogin = async () => {
    setDemoLoading(true);
    try {
      await login('rider@ridetrail.app', 'RideTrail2026!');
      showToast('Signed in as Demo Rider (Aarav Mehta)', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setDemoLoading(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 pb-24 sm:px-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-500/15 text-orange-500">
            <Route className="h-7 w-7" />
          </span>
          <h1 className="mt-4 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Your Ride Logbook & Visited Map
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            Sign in to track total kilometers ridden, save favorite routes, check in at visited viewpoints with photos & notes, and hide visited spots in future itineraries.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/login"
              className="inline-flex h-12 items-center rounded-2xl bg-orange-500 px-6 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600"
            >
              Sign In / Create Account
            </Link>
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={demoLoading}
              className="inline-flex h-12 items-center rounded-2xl border border-slate-300 px-5 text-sm font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {demoLoading ? 'Loading Demo...' : 'Try Demo Rider Account'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const visitedPlaces = user.visitedPlaces || [];
  const savedRoutes = user.savedRoutes || [];
  const wishlistPlaces = user.wishlist || [];
  const totalKm = savedRoutes.reduce((sum, r) => sum + (Number(r.distanceKm) || 0), 0);
  const favoriteSpots = [
    ...visitedPlaces.filter((vp) => favoriteIds.includes(vp.placeId)).map((vp) => ({
      id: vp.placeId,
      name: vp.name,
      category: vp.category,
      photo: vp.photo,
      bestTimeLabel: vp.notes || 'Saved favorite',
    })),
    ...wishlistPlaces.map((w) => ({
      id: w.placeId,
      name: w.name,
      category: w.category,
      photo: w.photo,
      bestTimeLabel: w.addedBy ? 'From rider suggestion' : 'Saved to wishlist',
    })),
  ];

  const visitedMapPins = visitedPlaces
    .filter((p) => p.lat && p.lng)
    .map((p, idx) => ({
      ...p,
      id: p.placeId,
      order: idx + 1,
      isVisited: true,
      bestTimeLabel: `Visited ${new Date(p.visitedAt).toLocaleDateString()}`,
    }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
            {user.bikeType}
          </span>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {user.name}&apos;s Rides
          </h1>
        </div>
        <Link
          to="/planner"
          className="inline-flex h-11 items-center gap-2 self-start rounded-2xl bg-orange-500 px-5 text-sm font-extrabold text-white shadow-md shadow-orange-500/25 hover:bg-orange-600"
        >
          Plan Next Ride
        </Link>
      </div>

      {/* Stat Cards */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Distance
          </span>
          <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-orange-600 dark:text-orange-400">
            {formatDistance(totalKm, preferences.units)}
          </p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Places Visited
          </span>
          <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {visitedPlaces.length}
          </p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Saved Routes
          </span>
          <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {savedRoutes.length}
          </p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Favorites
          </span>
          <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {favoriteIds.length}
          </p>
        </div>
      </div>

      {/* Map + Chart */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RideMap
            stops={visitedMapPins}
            className="h-[320px] sm:h-[360px] w-full rounded-3xl"
          />
        </div>
        <div className="lg:col-span-5">
          <DistanceBarChart routes={savedRoutes} units={preferences.units} />
        </div>
      </div>

      {/* Tabs: Visited | Routes | Favorites */}
      <div className="mt-8 flex gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {[
          { id: 'visited', label: `Visited Places (${visitedPlaces.length})`, icon: CheckCircle2 },
          { id: 'routes', label: `Past & Saved Routes (${savedRoutes.length})`, icon: Bookmark },
          { id: 'favorites', label: `Favorites (${favoriteIds.length})`, icon: Heart },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === id
                ? 'bg-orange-500 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="mt-5">
        {activeTab === 'visited' && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visitedPlaces.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No places checked in yet. Mark stops as visited from the Planner or Start Ride mode!
              </p>
            ) : (
              visitedPlaces.map((vp) => (
                <article
                  key={vp.placeId}
                  className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  {vp.photo && (
                    <img src={vp.photo} alt={vp.name} className="h-40 w-full object-cover" />
                  )}
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                          ✓ Visited • {vp.category}
                        </span>
                        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          {vp.name}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeVisitedPlace(vp.placeId)}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                        aria-label={`Remove ${vp.name} from visited`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-amber-400">
                      {Array.from({ length: vp.rating || 5 }).map((_, i) => (
                        <Star key={i} className="h-3.5 w-3.5 fill-amber-400" />
                      ))}
                      <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
                        {new Date(vp.visitedAt).toLocaleDateString()}
                      </span>
                    </div>
                    {vp.notes && (
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{vp.notes}</p>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        )}

        {activeTab === 'routes' && (
          <div className="grid gap-4 md:grid-cols-2">
            {savedRoutes.map((route) => (
              <article
                key={route.id}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-orange-600 dark:text-orange-400">
                      {route.routeType} • {route.completed ? 'Completed' : 'Planned'}
                    </span>
                    <h3 className="mt-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                      {route.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      From {route.startLabel} • {new Date(route.date).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteSavedRoute(route.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                    aria-label={`Delete route ${route.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-3 text-sm font-bold text-slate-800 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1">
                    <Navigation className="h-4 w-4 text-orange-500" />
                    {formatDistance(route.distanceKm, preferences.units)}
                  </span>
                  <span>• {formatDuration(route.durationMin)}</span>
                  <span className="text-amber-500">★ {route.scenicRating}</span>
                </div>

                {route.stops?.length > 0 && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Stops: {route.stops.join(' → ')}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}

        {activeTab === 'favorites' && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {favoriteSpots.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Tap the heart icon on any spot in the Planner to bookmark your favorites.
              </p>
            ) : (
              favoriteSpots.map((spot) => (
                <article
                  key={spot.id}
                  className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <img src={spot.photo} alt={spot.name} className="h-36 w-full object-cover" />
                  <div className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-orange-600 dark:text-orange-400">
                        {spot.category}
                      </span>
                      {visitedIds.includes(spot.id) && (
                        <span className="text-[11px] font-bold text-emerald-500">✓ Visited</span>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                      {spot.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {spot.bestTimeLabel}
                    </p>
                  </div>
                </article>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

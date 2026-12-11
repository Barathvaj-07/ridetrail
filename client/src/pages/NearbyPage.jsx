import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  BedDouble,
  Bike,
  Fuel,
  Landmark,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  ShieldAlert,
  Utensils,
  WifiOff,
  Wrench,
} from 'lucide-react';
import RideMap from '../components/RideMap.jsx';
import { CardListSkeleton } from '../components/Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { useNearbyPlaces } from '../hooks/useNearbyPlaces.js';
import { getCachedEssentialsInstant } from '../services/placesService.js';
import { formatDistance } from '../utils/geo.js';

const FILTERS = [
  { id: 'all', label: 'All Essentials', icon: MapPin },
  { id: 'mechanic', label: 'Mechanics & Service', icon: Wrench, priority: true },
  { id: 'dealership', label: 'Showrooms & Dealers', icon: Bike },
  { id: 'restaurant', label: 'Dhabas & Cafés', icon: Utensils },
  { id: 'stay', label: 'Stays & Hostels', icon: BedDouble },
  { id: 'fuel', label: 'Fuel & EV Charge', icon: Fuel },
  { id: 'puncture', label: 'Puncture Repair', icon: ShieldAlert },
  { id: 'atm', label: 'ATMs', icon: Landmark },
];

export default function NearbyPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { startLocation, userGpsLocation, setActiveRouteTarget } = useRide();
  const { preferences } = useAuth();

  const isEmergencyQuery = searchParams.get('emergency') === '1';
  const [activeFilter, setActiveFilter] = useState(isEmergencyQuery ? 'mechanic' : 'all');
  const [emergencyMode, setEmergencyMode] = useState(isEmergencyQuery);
  const [essentials, setEssentials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [offlineBanner, setOfflineBanner] = useState(false);
  const fetchNearby = useNearbyPlaces();

  useEffect(() => {
    if (isEmergencyQuery) {
      setEmergencyMode(true);
      setActiveFilter('mechanic');
    }
  }, [isEmergencyQuery]);

  const loadEssentials = () => {
    const instant = getCachedEssentialsInstant(startLocation.lat, startLocation.lng);
    if (instant) {
      setEssentials(instant);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError('');
    setOfflineBanner(false);
    fetchNearby(
      { lat: startLocation.lat, lng: startLocation.lng },
      emergencyMode ? 'mechanic' : activeFilter,
      25000
    )
      .then(({ essentials: items, offlineFallback }) => {
        setEssentials(items);
        setOfflineBanner(Boolean(offlineFallback));
      })
      .catch((err) => {
        setError(err.message || 'Failed to fetch nearby essentials.');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    loadEssentials();
  }, [startLocation.lat, startLocation.lng]);

  const filteredItems = useMemo(() => {
    if (emergencyMode) {
      return essentials.filter(
        (e) => e.category === 'mechanic' || e.category === 'puncture' || e.emergency
      );
    }
    if (activeFilter === 'all') return essentials;
    return essentials.filter((e) => e.category === activeFilter);
  }, [essentials, activeFilter, emergencyMode]);

  const handleGetDirections = (item) => {
    setActiveRouteTarget({
      title: `Directions to ${item.name}`,
      waypoints: [startLocation, { lat: item.lat, lng: item.lng, name: item.name }],
    });
    navigate('/routes');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
            Live Overpass Support • {startLocation.label.split(',')[0]}
          </span>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Nearby Rider Essentials
          </h1>
        </div>

        <button
          type="button"
          onClick={() =>
            setEmergencyMode((prev) => {
              const next = !prev;
              setActiveFilter(next ? 'mechanic' : 'all');
              return next;
            })
          }
          className={`inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl px-5 py-3 text-sm font-extrabold shadow-lg transition cursor-pointer ${
            emergencyMode
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'bg-red-600 text-white shadow-red-600/30 hover:bg-red-700'
          }`}
        >
          <AlertOctagon className="h-5 w-5" />
          {emergencyMode ? 'Exit Emergency Filter' : 'Emergency Bike Help (Mechanics & Puncture)'}
        </button>
      </div>

      {offlineBanner && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <WifiOff className="h-5 w-5 shrink-0 text-amber-500" />
          <span>Showing cached Overpass essentials while offline.</span>
        </div>
      )}

      {emergencyMode && (
        <div className="mt-4 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-900 dark:text-red-200">
          <div className="flex items-start gap-3">
            <Wrench className="h-5 w-5 shrink-0 text-red-500 mt-0.5" />
            <div>
              <p className="font-bold">Emergency Breakdown Mode Active</p>
              <p className="mt-0.5 opacity-90">
                Showing nearest motorcycle mechanics, repair shops, and puncture points sorted by distance.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Category Chips */}
      <div className="mt-5 flex gap-2 overflow-x-auto pb-2" role="tablist">
        {FILTERS.map(({ id, label, icon: Icon, priority }) => {
          const active = !emergencyMode && activeFilter === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setEmergencyMode(false);
                setActiveFilter(id);
              }}
              className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-bold transition cursor-pointer ${
                active
                  ? 'bg-orange-500 text-white shadow-md shadow-orange-500/20'
                  : priority
                  ? 'border border-red-500/40 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-3 order-2 lg:order-1">
          {error ? (
            <div className="rounded-3xl border border-red-500/40 bg-red-500/10 p-6 text-center">
              <AlertTriangle className="mx-auto h-7 w-7 text-red-500" />
              <p className="mt-2 font-bold text-slate-900 dark:text-white">{error}</p>
              <button
                type="button"
                onClick={loadEssentials}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry Overpass Query
              </button>
            </div>
          ) : loading ? (
            <CardListSkeleton count={4} />
          ) : filteredItems.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
                No matching places found within 25 km
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Try switching back to All Essentials or selecting another location on the Planner.
              </p>
              <button
                type="button"
                onClick={() => {
                  setEmergencyMode(false);
                  setActiveFilter('all');
                }}
                className="mt-4 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-white cursor-pointer"
              >
                Show All Essentials
              </button>
            </div>
          ) : (
            filteredItems.map((item) => (
              <article
                key={item.id}
                className={`rounded-3xl border p-4 transition ${
                  item.category === 'mechanic' || item.category === 'puncture'
                    ? 'border-red-500/30 bg-white shadow-sm dark:border-red-500/25 dark:bg-slate-900'
                    : 'border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                          item.category === 'mechanic' || item.category === 'puncture'
                            ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                            : 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                        }`}
                      >
                        {item.brand ? `${item.category} • ${item.brand}` : item.category}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          item.isOpen
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {item.isOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>
                    <Link
                      to={`/place/${encodeURIComponent(item.id)}?name=${encodeURIComponent(
                        item.name
                      )}&lat=${item.lat}&lng=${item.lng}&category=${encodeURIComponent(
                        item.category
                      )}`}
                      className="mt-1.5 block font-display text-lg font-bold text-slate-900 hover:text-orange-600 dark:text-white dark:hover:text-orange-400"
                    >
                      {item.name}
                    </Link>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{item.address}</p>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="block font-display text-base font-extrabold text-slate-900 dark:text-white">
                      {formatDistance(item.distanceKm, preferences.units)}
                    </span>
                    <span className="text-[11px] text-slate-400">OSM live</span>
                  </div>
                </div>

                {item.bikerHighlight && (
                  <p className="mt-2.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                    🏍️ {item.bikerHighlight}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {(item.services || []).map((srv) => (
                    <span
                      key={srv}
                      className="rounded-lg border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      {srv}
                    </span>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Hours: {item.hours}
                  </span>
                  <div className="flex items-center gap-2">
                    {item.phone && (
                      <a
                        href={`tel:${item.phone.replace(/\s+/g, '')}`}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-100 cursor-pointer"
                      >
                        <Phone className="h-3.5 w-3.5 text-emerald-500" />
                        Call
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleGetDirections(item)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      Get Directions
                    </button>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>

        <div className="lg:col-span-6 order-1 lg:order-2">
          <div className="sticky-map-col lg:sticky lg:top-20">
            <RideMap
              center={[startLocation.lat, startLocation.lng]}
              startLocation={startLocation}
              userGpsLocation={userGpsLocation}
              essentials={filteredItems}
              className="h-[320px] sm:h-[400px] lg:h-[600px] w-full rounded-3xl"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

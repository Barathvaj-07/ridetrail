import { useEffect, useState } from 'react';
import { Bike, CheckCircle2, Fuel, Moon, Save, Server, Sun, SunMoon, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { fetchConfigStatus } from '../services/api.js';

const BIKE_PRESETS = [
  'Royal Enfield Himalayan 450',
  'KTM 390 Adventure',
  'Honda CB350 / Hness',
  'Yamaha MT-15 / R15',
  'Bajaj Dominar 400',
  'TVS Apache RR 310',
  'Triumph Scrambler 400X',
  'Adventure / Touring Motorcycle',
];

export default function SettingsPage() {
  const { themePreference, setThemePreference, autoLabel, nextSwitchLabel } = useTheme();
  const { preferences, updatePreferences, isAuthenticated } = useAuth();
  const { showToast } = useRide();

  const [units, setUnits] = useState(preferences.units || 'km');
  const [bikeType, setBikeType] = useState(preferences.bikeType || BIKE_PRESETS[0]);
  const [fuelRangeKm, setFuelRangeKm] = useState(preferences.fuelRangeKm || 320);
  const [preferScenic, setPreferScenic] = useState(preferences.preferScenic ?? true);
  const [avoidHighways, setAvoidHighways] = useState(preferences.avoidHighways ?? false);
  const [saving, setSaving] = useState(false);
  const [apiStatus, setApiStatus] = useState(null);

  useEffect(() => {
    fetchConfigStatus()
      .then((res) => setApiStatus(res))
      .catch(() => {});
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updatePreferences({
        units,
        bikeType,
        fuelRangeKm: Number(fuelRangeKm),
        preferScenic,
        avoidHighways,
        theme: themePreference,
      });
      showToast(
        isAuthenticated ? 'Settings saved to your rider profile!' : 'Settings saved locally!',
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 pb-24 sm:px-6">
      <span className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
        Cockpit & Bike Profile
      </span>
      <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
        Rider Settings
      </h1>

      <form onSubmit={handleSave} className="mt-6 space-y-6">
        {/* Theme Section */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Appearance & Solar Auto Mode
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Auto switches between Day (Light) and Night (Dark) using local sunrise & sunset via SunCalc.
              </p>
            </div>
            {autoLabel && (
              <span className="rounded-xl bg-orange-500/15 px-3 py-1.5 text-xs font-bold text-orange-600 dark:text-orange-400 shrink-0">
                {autoLabel} • {nextSwitchLabel}
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              { id: 'auto', label: 'Auto (Sunrise/Sunset)', icon: SunMoon },
              { id: 'light', label: 'Daylight', icon: Sun },
              { id: 'dark', label: 'Night Ride', icon: Moon },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setThemePreference(id)}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-4 text-center text-xs font-bold transition cursor-pointer ${
                  themePreference === id
                    ? 'border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-5 w-5" />
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* Units & Motorcycle */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-5">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Bike className="h-5 w-5 text-orange-500" />
            Motorcycle & Distance Units
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Distance Units
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {['km', 'miles'].map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnits(u)}
                    className={`h-11 rounded-xl text-xs font-extrabold uppercase transition cursor-pointer ${
                      units === u
                        ? 'bg-orange-500 text-white'
                        : 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {u === 'km' ? 'Kilometers (km)' : 'Miles (mi)'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="bike-type-select"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                Bike Model / Class
              </label>
              <select
                id="bike-type-select"
                value={bikeType}
                onChange={(e) => setBikeType(e.target.value)}
                className="mt-2 h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {BIKE_PRESETS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="fuel-range"
                className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                <Fuel className="h-4 w-4 text-emerald-500" />
                Full-Tank Fuel Range
              </label>
              <span className="font-display text-sm font-extrabold text-orange-600 dark:text-orange-400">
                {fuelRangeKm} km
              </span>
            </div>
            <input
              id="fuel-range"
              type="range"
              min="120"
              max="650"
              step="10"
              value={fuelRangeKm}
              onChange={(e) => setFuelRangeKm(Number(e.target.value))}
              className="mt-2 w-full accent-orange-500 cursor-pointer"
            />
          </div>
        </section>

        {/* Routing Preferences */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Default Route Preferences
          </h2>

          <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
            <div>
              <span className="block text-sm font-bold text-slate-900 dark:text-white">
                Prefer Scenic / Twisties by Default
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Automatically pre-selects the Scenic route in Route Comparison.
              </span>
            </div>
            <input
              type="checkbox"
              checked={preferScenic}
              onChange={(e) => setPreferScenic(e.target.checked)}
              className="h-5 w-5 rounded accent-orange-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
            <div>
              <span className="block text-sm font-bold text-slate-900 dark:text-white">
                Avoid Multi-Lane Expressways
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Prioritizes ghat roads, coastal lanes, and countryside tarmac.
              </span>
            </div>
            <input
              type="checkbox"
              checked={avoidHighways}
              onChange={(e) => setAvoidHighways(e.target.checked)}
              className="h-5 w-5 rounded accent-orange-500"
            />
          </label>
        </section>

        <button
          type="submit"
          disabled={saving}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-orange-500 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving Preferences...' : 'Save Settings'}
        </button>
      </form>

      {/* Live API & Integration Diagnostics */}
      {apiStatus && (
        <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Server className="h-4 w-4 text-orange-500" />
            API & Service Configuration Status
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
            {[
              {
                label: 'Google Maps Browser Key (VITE_GOOGLE_MAPS_API_KEY)',
                active: Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()),
              },
              {
                label: 'Google Map ID (VITE_GOOGLE_MAP_ID)',
                active: Boolean(import.meta.env.VITE_GOOGLE_MAP_ID?.trim()),
              },
              {
                label: 'Google Routes TWO_WHEELER & Places (GOOGLE_SERVER_KEY)',
                active: apiStatus.status?.googleRoutes,
              },
              { label: 'Overpass + Wikipedia Fallback', active: apiStatus.status?.overpassPlaces },
              { label: 'Open-Meteo Weather & Daylight', active: apiStatus.status?.openMeteoWeather },
              { label: 'OSRM Routing Fallback', active: apiStatus.status?.osrmFallback },
              { label: 'OpenRouteService Key (ORS_API_KEY)', active: apiStatus.status?.openRouteService },
              { label: 'MongoDB Cluster (MONGODB_URI)', active: apiStatus.status?.mongodb },
              { label: 'Google OAuth (GOOGLE_CLIENT_ID)', active: apiStatus.status?.googleOAuth },
              { label: 'AI Ride Co-Pilot (GEMINI_API_KEY)', active: apiStatus.status?.aiCopilotGemini },
              { label: 'Cloudinary Media (CLOUDINARY_*)', active: apiStatus.status?.cloudinaryStorage },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800"
              >
                <span className="font-medium text-slate-700 dark:text-slate-300">{row.label}</span>
                {row.active ? (
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-400">
                    <XCircle className="h-3.5 w-3.5" /> Optional / Not Set
                  </span>
                )}
              </div>
            ))}
          </div>
          {apiStatus.warnings?.length > 0 && (
            <ul className="mt-3 space-y-1 text-[11px] text-amber-700 dark:text-amber-300">
              {apiStatus.warnings.map((w, i) => (
                <li key={i}>• {w}</li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

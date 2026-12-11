import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bike,
  Clock,
  Compass,
  MapPin,
  Navigation,
  Route,
  ShieldCheck,
  Sparkles,
  SunMoon,
  Wrench,
} from 'lucide-react';
import { useRide } from '../context/RideContext.jsx';
import { PRESET_LOCATIONS } from '../data/fallbackData.js';

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Set Location & Ride Window',
    desc: 'Auto-detect GPS or pick a trailhead, enter how many hours you have, and set your departure time.',
    icon: Clock,
  },
  {
    step: '02',
    title: 'Get a Smart Timed Loop',
    desc: 'We order viewpoints, forts, waterfalls, and temples around sunrise/sunset light, opening hours, and crowds.',
    icon: Sparkles,
  },
  {
    step: '03',
    title: 'Pick Scenic Twisties & Ride',
    desc: 'Compare Shortest, Scenic, and Long routes, track nearby mechanics & dhabas, and log every visited stop.',
    icon: Route,
  },
];

const FEATURES = [
  {
    title: 'Time-Based Sightseeing Planner',
    desc: 'Fits every stop inside your 2-hour sprint or full-day tour with automatic recalculation when you reorder.',
    icon: Compass,
    accent: 'text-orange-500 bg-orange-500/15',
  },
  {
    title: 'Priority Breakdown & Mechanics',
    desc: 'Instant SOS filter surfaces 24/7 motorcycle mechanics, puncture labs, and OEM dealerships with tap-to-call.',
    icon: Wrench,
    accent: 'text-red-500 bg-red-500/15',
  },
  {
    title: '3-Way Rider Route Options',
    desc: 'Choose Shortest, Scenic Twisties, or Long Explorer loops with road quality, traffic, and fuel-range alerts.',
    icon: Navigation,
    accent: 'text-amber-500 bg-amber-500/15',
  },
  {
    title: 'Rider Logbook & Dark Cockpit',
    desc: 'Track total km, pin visited spots with photos & notes, hide already-visited stops, and ride day or night.',
    icon: SunMoon,
    accent: 'text-emerald-500 bg-emerald-500/15',
  },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { setStartLocation, availableHours, setAvailableHours } = useRide();

  const handleQuickLaunch = (e) => {
    e.preventDefault();
    navigate('/planner');
  };

  return (
    <div className="pb-20 md:pb-10">
      {/* Hero Section — transparent stage letting the live 3D Three.js sky & mountain pass shine */}
      <section className="relative overflow-hidden border-b border-white/10 bg-gradient-to-r from-slate-950/80 via-slate-950/40 to-transparent text-white">

        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-22">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-orange-500/40 bg-orange-500/15 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-orange-300">
              <Bike className="h-4 w-4" /> Built for Two-Wheel Explorers
            </span>
            <h1 className="mt-5 font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
              Every Hour on Two Wheels,{' '}
              <span className="bg-gradient-to-r from-orange-400 to-amber-300 bg-clip-text text-transparent">
                Perfectly Timed.
              </span>
            </h1>
            <p className="mt-5 max-w-2xl text-base sm:text-lg text-slate-300 leading-relaxed">
              Enter where you are and how much time you have. RideTrail builds an ordered sightseeing loop tuned for sunrise vistas, open hours, and curvy roads—with mechanics, fuel, and dhabas along the way.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/planner"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-orange-500 px-6 py-3.5 text-sm font-extrabold text-white shadow-xl shadow-orange-500/30 hover:bg-orange-600 transition"
              >
                Plan a Sightseeing Ride
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/nearby?emergency=1"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-red-400/40 bg-red-500/15 px-5 py-3.5 text-sm font-bold text-red-200 hover:bg-red-500/25 transition"
              >
                <Wrench className="h-4 w-4" />
                Nearby Bike Mechanics
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-6 text-xs font-semibold text-slate-400">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> Free OpenStreetMap & OSRM Routing
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-orange-400" /> Offline Cached Itineraries
              </span>
            </div>
          </div>

          {/* Quick Start Planner Card */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleQuickLaunch}
              className="rounded-3xl border border-white/15 bg-slate-900/90 p-6 shadow-2xl backdrop-blur-md"
            >
              <h2 className="font-display text-xl font-bold text-white">Quick Ride Launcher</h2>
              <p className="mt-1 text-xs text-slate-400">
                Pick a starting region and ride duration to jump straight into your itinerary.
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="hero-hub"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-400"
                  >
                    Starting Hub
                  </label>
                  <select
                    id="hero-hub"
                    onChange={(e) => {
                      const found = PRESET_LOCATIONS.find((p) => p.label === e.target.value);
                      if (found) setStartLocation(found);
                    }}
                    className="mt-1.5 h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm font-semibold text-white focus:border-orange-500 focus:outline-none"
                  >
                    {PRESET_LOCATIONS.map((hub) => (
                      <option key={hub.label} value={hub.label}>
                        {hub.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
                    <span>Time Available</span>
                    <span className="text-orange-400">{availableHours} Hours</span>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {[3, 5, 8, 10].map((hr) => (
                      <button
                        key={hr}
                        type="button"
                        onClick={() => setAvailableHours(hr)}
                        className={`h-11 rounded-xl text-xs font-bold transition cursor-pointer ${
                          availableHours === hr
                            ? 'bg-orange-500 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {hr}h
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 hover:brightness-110 transition cursor-pointer"
                >
                  <Compass className="h-4 w-4" />
                  Generate Timed Itinerary
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="text-center max-w-2xl mx-auto">
          <span className="text-xs font-bold uppercase tracking-widest text-orange-600 dark:text-orange-400">
            How RideTrail Works
          </span>
          <h2 className="mt-2 font-display text-3xl font-extrabold text-slate-900 dark:text-white">
            From Kickstand Up to Sunset Stop
          </h2>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {HOW_IT_WORKS.map(({ step, title, desc, icon: Icon }) => (
            <div
              key={step}
              className="rounded-3xl border border-slate-200/80 bg-white/85 backdrop-blur-md p-6 shadow-sm dark:border-slate-800/80 dark:bg-slate-900/80"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/15 text-orange-600 dark:text-orange-400">
                  <Icon className="h-6 w-6" />
                </span>
                <span className="font-display text-3xl font-extrabold text-slate-200 dark:text-slate-800">
                  {step}
                </span>
              </div>
              <h3 className="mt-5 font-display text-xl font-bold text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ title, desc, icon: Icon, accent }) => (
            <div
              key={title}
              className="rounded-3xl border border-slate-200/80 bg-white/85 backdrop-blur-md p-5 shadow-sm dark:border-slate-800/80 dark:bg-slate-900/80"
            >
              <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${accent}`}>
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

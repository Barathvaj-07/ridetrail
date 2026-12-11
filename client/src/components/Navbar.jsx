import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bike,
  BookmarkCheck,
  Compass,
  Flame,
  Gift,
  LogOut,
  MapPin,
  MessageCircle,
  Moon,
  Navigation,
  Settings,
  Sun,
  SunMoon,
  User,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';

const NAV_ITEMS = [
  { to: '/planner', label: 'Planner', icon: Compass },
  { to: '/nearby', label: 'Nearby', icon: MapPin },
  { to: '/routes', label: 'Routes', icon: Navigation },
  { to: '/feed', label: 'Feed', icon: Flame },
  { to: '/suggestions', label: 'Suggestions', icon: Gift },
];

export default function Navbar() {
  const { themePreference, setThemePreference, isDark, autoLabel, nextSwitchLabel } = useTheme();
  const {
    user,
    isAuthenticated,
    logout,
    unreadNotifications,
    unreadMessages,
    pendingSuggestionsCount,
  } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        {/* Brand */}
        <Link
          to="/"
          className="flex items-center gap-2.5 text-slate-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded-lg shrink-0"
        >
          <span className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-md shadow-orange-500/25">
            <Bike className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <span className="font-display text-base sm:text-lg font-extrabold tracking-tight">
              RideTrail
            </span>
            <span className="hidden lg:block text-[10px] font-semibold uppercase tracking-widest text-orange-600 dark:text-orange-400">
              Moto Community
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `relative flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-orange-500/12 text-orange-600 dark:bg-orange-500/20 dark:text-orange-400'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
              {to === '/suggestions' && pendingSuggestionsCount > 0 && (
                <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white">
                  {pendingSuggestionsCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Emergency Mechanics */}
          <button
            type="button"
            onClick={() => navigate('/nearby?emergency=1')}
            className="inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-xl bg-red-600 px-2.5 sm:px-3 text-xs font-bold text-white shadow-sm shadow-red-600/30 hover:bg-red-700 cursor-pointer"
            aria-label="Emergency bike help and mechanics"
          >
            <Wrench className="h-4 w-4" />
            <span className="hidden xl:inline">Emergency</span>
            <span className="xl:hidden">SOS</span>
          </button>

          {/* Theme Switcher (Light / Dark / Auto) + Solar Indicator */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            {[
              { id: 'light', icon: Sun, label: 'Light theme' },
              { id: 'auto', icon: SunMoon, label: 'Auto solar theme' },
              { id: 'dark', icon: Moon, label: 'Dark theme' },
            ].map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setThemePreference(id)}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer ${
                  themePreference === id
                    ? 'bg-white text-orange-600 shadow-sm dark:bg-slate-800 dark:text-orange-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
                aria-label={label}
                title={label}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>

          {autoLabel && (
            <div
              className="hidden md:flex flex-col leading-none rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
              title={`Theme automatically switches based on local sunrise & sunset (${nextSwitchLabel})`}
            >
              <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                {autoLabel}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                {nextSwitchLabel}
              </span>
            </div>
          )}

          {/* Messages & Notifications */}
          {isAuthenticated && (
            <>
              <Link
                to="/messages"
                className="relative hidden sm:flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                aria-label="Messages"
                title="Messages"
              >
                <MessageCircle className="h-4 w-4" />
                {unreadMessages > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white">
                    {unreadMessages}
                  </span>
                )}
              </Link>

              <Link
                to="/notifications"
                className="relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                    {unreadNotifications}
                  </span>
                )}
              </Link>
            </>
          )}

          {/* Profile Avatar Menu or Sign In */}
          {isAuthenticated ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex h-9 sm:h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 sm:px-2.5 text-sm font-semibold text-slate-800 hover:border-orange-500/50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
                aria-label="Open profile menu"
              >
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name}
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <User className="h-4 w-4 text-orange-500" />
                )}
                <span className="hidden sm:inline max-w-[90px] truncate">
                  {user.name.split(' ')[0]}
                </span>
              </button>

              {menuOpen && (
                <div
                  className="absolute right-0 mt-2 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                  onClick={() => setMenuOpen(false)}
                >
                  <Link
                    to={`/profile/${user.username || 'me'}`}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <User className="h-4 w-4 text-orange-500" /> Public Profile (@{user.username})
                  </Link>
                  <Link
                    to="/my-rides"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <BookmarkCheck className="h-4 w-4 text-emerald-500" /> My Rides Logbook
                  </Link>
                  <Link
                    to="/suggestions"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Gift className="h-4 w-4 text-amber-500" /> Suggestions & Trips
                  </Link>
                  <Link
                    to="/settings"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Settings className="h-4 w-4 text-slate-400" /> Settings
                  </Link>
                  <hr className="my-1 border-slate-200 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={logout}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" /> Log Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              to="/login"
              className="inline-flex h-9 sm:h-10 items-center rounded-xl bg-slate-900 px-3 sm:px-3.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 dark:bg-orange-500 dark:hover:bg-orange-600 transition"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

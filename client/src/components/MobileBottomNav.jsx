import { NavLink } from 'react-router-dom';
import { Compass, Flame, MapPin, MessageCircle, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function MobileBottomNav() {
  const { user, isAuthenticated, unreadMessages } = useAuth();
  const profilePath = isAuthenticated ? `/profile/${user?.username || 'me'}` : '/login';

  const MOBILE_TABS = [
    { to: '/planner', label: 'Planner', icon: Compass },
    { to: '/nearby', label: 'Nearby', icon: MapPin },
    { to: '/feed', label: 'Feed', icon: Flame },
    { to: '/messages', label: 'Messages', icon: MessageCircle, badge: unreadMessages },
    { to: profilePath, label: 'Profile', icon: User },
  ];

  return (
    <nav
      className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 pb-safe"
      aria-label="Mobile navigation"
    >
      <div className="grid grid-cols-5">
        {MOBILE_TABS.map(({ to, label, icon: Icon, badge }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                isActive
                  ? 'text-orange-600 dark:text-orange-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`relative flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                    isActive ? 'bg-orange-500/15 dark:bg-orange-500/20' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {badge > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 text-[9px] font-extrabold text-white">
                      {badge}
                    </span>
                  )}
                </span>
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

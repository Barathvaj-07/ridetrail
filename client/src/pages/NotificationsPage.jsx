import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { CardListSkeleton } from '../components/Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { apiRequest } from '../services/api.js';
import { connectSocket } from '../services/socketService.js';

export default function NotificationsPage() {
  const { refreshCounts } = useAuth();
  const { showToast } = useRide();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = () => {
    setLoading(true);
    apiRequest('/notifications')
      .then((res) => setNotifications(res.notifications || []))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadNotifications();
    const sock = connectSocket();
    const onNew = (n) => setNotifications((prev) => [n, ...prev]);
    sock.on('notification:new', onNew);
    return () => sock.off('notification:new', onNew);
  }, []);

  const markAllRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    refreshCounts();
    showToast('All notifications marked read', 'success');
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-24 sm:px-6 space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <Bell className="h-6 w-6 text-orange-500" /> Notifications
        </h1>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold dark:border-slate-700 cursor-pointer"
          >
            <CheckCheck className="h-4 w-4 text-emerald-500" /> Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <CardListSkeleton count={4} />
      ) : notifications.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          You&apos;re all caught up! Likes, comments, follows, messages, and rider suggestions appear here in real time.
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => (
            <Link
              key={n.id}
              to={n.link || '/feed'}
              onClick={() => {
                if (!n.read) {
                  apiRequest(`/notifications/${n.id}/read`, { method: 'POST' }).then(refreshCounts);
                }
              }}
              className={`block rounded-2xl border p-4 transition ${
                n.read
                  ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                  : 'border-orange-500/40 bg-orange-500/10'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{n.body}</p>}
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {new Date(n.createdAt).toLocaleDateString()}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

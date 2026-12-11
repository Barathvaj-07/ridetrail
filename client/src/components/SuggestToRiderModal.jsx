import { useEffect, useState } from 'react';
import { Gift, Search, Send, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { apiRequest } from '../services/api.js';

/**
 * "Don't miss this" — Suggest a place, route, or post to another rider's inbox.
 */
export default function SuggestToRiderModal({ itemType = 'place', itemData, onClose }) {
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useRide();
  const [query, setQuery] = useState('');
  const [riders, setRiders] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      apiRequest(`/users/search?q=${encodeURIComponent(query)}`)
        .then((res) => {
          const list = (res.users || []).filter((u) => u.id !== user?.id);
          setRiders(list);
          if (!selectedUserId && list[0]) setSelectedUserId(list[0].id);
        })
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [query, user?.id]);

  if (!itemData) return null;

  const handleSend = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      showToast('Sign in to suggest stops to fellow riders.', 'info');
      return;
    }
    if (!selectedUserId) {
      showToast('Select a rider first.', 'error');
      return;
    }
    setSending(true);
    try {
      await apiRequest('/suggestions', {
        method: 'POST',
        body: JSON.stringify({
          toUserId: selectedUserId,
          itemType,
          itemData,
          note,
        }),
      });
      showToast('Sent "Don’t miss this!" suggestion!', 'success');
      onClose();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
              <Gift className="h-3.5 w-3.5" /> Don&apos;t Miss This
            </span>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
              Suggest to a Rider
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[290px]">
              {itemData.name || itemData.caption}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSend} className="mt-4 space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search rider by name or @username..."
              className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="max-h-40 space-y-1.5 overflow-y-auto">
            {riders.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedUserId(r.id)}
                className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  selectedUserId === r.id
                    ? 'border-orange-500 bg-orange-500/10'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="h-8 w-8 rounded-full bg-orange-500/20 flex items-center justify-center text-xs font-bold text-orange-600 overflow-hidden">
                  {r.avatar ? (
                    <img src={r.avatar} alt={r.name} className="h-full w-full object-cover" />
                  ) : (
                    r.name[0]
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{r.name}</p>
                  <p className="truncate text-xs text-slate-500">@{r.username} • {r.bikeType}</p>
                </div>
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Tip or Note
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why shouldn't they miss this?"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={sending || !selectedUserId}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-orange-500 text-sm font-extrabold text-white hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {sending ? 'Sending...' : 'Send Suggestion'}
          </button>
        </form>
      </div>
    </div>
  );
}

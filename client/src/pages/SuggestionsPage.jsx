import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookmarkPlus,
  Check,
  Compass,
  Gift,
  MapPin,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { CardListSkeleton } from '../components/Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { apiRequest } from '../services/api.js';
import { recalculateItinerary } from '../services/itineraryEngine.js';
import { connectSocket } from '../services/socketService.js';

export default function SuggestionsPage() {
  const navigate = useNavigate();
  const { user, visitedIds, refreshCounts } = useAuth();
  const { startLocation, setStartLocation, startTimeStr, itinerary, setItinerary, setActiveRouteTarget, showToast } = useRide();

  const [incoming, setIncoming] = useState([]);
  const [sent, setSent] = useState([]);
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);

  // New Shared Trip form
  const [newTripTitle, setNewTripTitle] = useState('');
  const [newTripType, setNewTripType] = useState('itinerary');
  const [riderQuery, setRiderQuery] = useState('');
  const [riders, setRiders] = useState([]);
  const [collabIds, setCollabIds] = useState([]);
  const [newStopInputs, setNewStopInputs] = useState({});

  const loadData = async () => {
    setLoading(true);
    try {
      const [sugRes, tripRes] = await Promise.all([
        apiRequest('/suggestions'),
        apiRequest('/suggestions/trips'),
      ]);
      setIncoming(sugRes.incoming || []);
      setSent(sugRes.sent || []);
      setTrips(tripRes.trips || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const sock = connectSocket();
    const onSug = (s) => setIncoming((prev) => [s, ...prev]);
    const onTrip = (updated) => {
      setTrips((prev) => {
        const exists = prev.some((t) => t.id === updated.id);
        return exists ? prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)) : [updated, ...prev];
      });
    };
    sock.on('suggestion:new', onSug);
    sock.on('trip:updated', onTrip);
    const handleOpenTripInPlanner = (trip) => {
    const start = trip.startLocation?.lat ? trip.startLocation : startLocation;
    if (trip.startLocation?.lat) setStartLocation(trip.startLocation);
    const validStops = (trip.stops || []).filter((s) => s.lat && s.lng);
    if (validStops.length > 0) {
      const calc = recalculateItinerary(validStops, start, startTimeStr, visitedIds);
      setItinerary({ ...calc, status: 'ok', message: null });
    }
    showToast(`Loaded "${trip.title}" into Planner!`, 'success');
    navigate('/planner');
  };

  return () => {
      sock.off('suggestion:new', onSug);
      sock.off('trip:updated', onTrip);
    };
  }, []);

  useEffect(() => {
    apiRequest(`/users/search?q=${encodeURIComponent(riderQuery)}`)
      .then((res) => setRiders((res.users || []).filter((u) => u.id !== user?.id)))
      .catch(() => {});
  }, [riderQuery, user?.id]);

  const handleRespond = async (sug, status) => {
    try {
      await apiRequest(`/suggestions/${sug.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ status, addToWishlist: status !== 'dismissed' }),
      });
      setIncoming((prev) => prev.map((s) => (s.id === sug.id ? { ...s, status } : s)));
      refreshCounts();

      if (status === 'accepted' && sug.itemType === 'place' && sug.itemData?.lat) {
        setActiveRouteTarget({
          title: `Accepted: ${sug.itemData.name}`,
          waypoints: [startLocation, sug.itemData],
        });
        showToast('Accepted & added to Wishlist! Opening Route options...', 'success');
        navigate('/routes');
      } else {
        showToast(
          status === 'saved' ? 'Saved to Wishlist for later!' : 'Suggestion dismissed.',
          'info'
        );
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateTrip = async (e) => {
    e.preventDefault();
    if (!newTripTitle.trim()) return;
    try {
      const res = await apiRequest('/suggestions/trips', {
        method: 'POST',
        body: JSON.stringify({
          title: newTripTitle,
          type: newTripType,
          collaboratorIds: collabIds,
          startLocation,
          stops: (itinerary?.stops || []).slice(0, 3).map((s) => ({
            id: s.id,
            name: s.name,
            category: s.category,
            lat: s.lat,
            lng: s.lng,
          })),
        }),
      });
      setTrips((prev) => [res.trip, ...prev]);
      setNewTripTitle('');
      setCollabIds([]);
      showToast('Shared trip created! Collaborators notified.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddTripStop = async (tripId) => {
    const name = (newStopInputs[tripId] || '').trim();
    if (!name) return;
    try {
      const res = await apiRequest(`/suggestions/trips/${tripId}/stops`, {
        method: 'POST',
        body: JSON.stringify({
          stop: {
            id: `custom-${Date.now()}`,
            name,
            category: 'viewpoint',
            lat: startLocation.lat + (Math.random() - 0.5) * 0.05,
            lng: startLocation.lng + (Math.random() - 0.5) * 0.05,
          },
        }),
      });
      setTrips((prev) => prev.map((t) => (t.id === tripId ? { ...t, ...res.trip } : t)));
      setNewStopInputs((prev) => ({ ...prev, [tripId]: '' }));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRemoveTripStop = async (tripId, stopId) => {
    try {
      const res = await apiRequest(`/suggestions/trips/${tripId}/stops/${stopId}`, {
        method: 'DELETE',
      });
      setTrips((prev) => prev.map((t) => (t.id === tripId ? { ...t, ...res.trip } : t)));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleOpenTripInPlanner = (trip) => {
    const start = trip.startLocation?.lat ? trip.startLocation : startLocation;
    if (trip.startLocation?.lat) setStartLocation(trip.startLocation);
    const validStops = (trip.stops || []).filter((s) => s.lat && s.lng);
    if (validStops.length > 0) {
      const calc = recalculateItinerary(validStops, start, startTimeStr, visitedIds);
      setItinerary({ ...calc, status: 'ok', message: null });
    }
    showToast(`Loaded "${trip.title}" into Planner!`, 'success');
    navigate('/planner');
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 pb-24 sm:px-6 space-y-8">
      <div>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
          <Gift className="h-3.5 w-3.5" /> Don&apos;t Miss This & Co-Editing
        </span>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Rider Suggestions & Shared Trips
        </h1>
      </div>

      {loading ? (
        <CardListSkeleton count={3} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Incoming Suggestions Inbox */}
          <section className="lg:col-span-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Suggestions Inbox ({incoming.length})
            </h2>
            {incoming.length === 0 ? (
              <p className="rounded-3xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                No suggestions yet. Riders can suggest spots, routes, or posts to you with &ldquo;Don&apos;t miss this!&rdquo;
              </p>
            ) : (
              incoming.map((sug) => (
                <article
                  key={sug.id}
                  className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold uppercase text-orange-600 dark:text-orange-400">
                        From @{sug.fromUser?.username || 'rider'} • {sug.itemType}
                      </span>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                        {sug.itemData?.name || sug.itemData?.caption}
                      </h3>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {sug.status}
                    </span>
                  </div>

                  {sug.note && (
                    <p className="mt-2 rounded-xl bg-orange-500/10 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
                      &ldquo;{sug.note}&rdquo;
                    </p>
                  )}

                  {sug.status === 'pending' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleRespond(sug, 'accepted')}
                        className="inline-flex h-9 items-center gap-1 rounded-xl bg-orange-500 px-3.5 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" /> Accept & Route
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespond(sug, 'saved')}
                        className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-300 px-3 text-xs font-bold dark:border-slate-700 cursor-pointer"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5 text-emerald-500" /> Save for Later
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespond(sug, 'dismissed')}
                        className="inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" /> Dismiss
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}

            {sent.length > 0 && (
              <div className="pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Sent by You ({sent.length})
                </h3>
                <div className="mt-2 space-y-2">
                  {sent.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900 flex justify-between"
                    >
                      <span>
                        <strong>{s.itemData?.name}</strong> → @{s.toUser?.username || 'rider'}
                      </span>
                      <span className="uppercase font-bold text-slate-400">{s.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Shared Itineraries & Shared Wishlists */}
          <section className="lg:col-span-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="h-5 w-5 text-orange-500" />
              Shared Itineraries & Wishlists
            </h2>

            <form
              onSubmit={handleCreateTrip}
              className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3"
            >
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newTripTitle}
                  onChange={(e) => setNewTripTitle(e.target.value)}
                  placeholder="New shared trip title..."
                  className="col-span-2 h-10 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={newTripType}
                  onChange={(e) => setNewTripType(e.target.value)}
                  className="h-10 rounded-xl border border-slate-300 bg-slate-50 px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="itinerary">Itinerary</option>
                  <option value="wishlist">Wishlist</option>
                </select>
              </div>

              <input
                type="text"
                value={riderQuery}
                onChange={(e) => setRiderQuery(e.target.value)}
                placeholder="Invite collaborators by name..."
                className="h-9 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex flex-wrap gap-1.5">
                {riders.slice(0, 6).map((r) => {
                  const active = collabIds.includes(r.id);
                  const handleOpenTripInPlanner = (trip) => {
    const start = trip.startLocation?.lat ? trip.startLocation : startLocation;
    if (trip.startLocation?.lat) setStartLocation(trip.startLocation);
    const validStops = (trip.stops || []).filter((s) => s.lat && s.lng);
    if (validStops.length > 0) {
      const calc = recalculateItinerary(validStops, start, startTimeStr, visitedIds);
      setItinerary({ ...calc, status: 'ok', message: null });
    }
    showToast(`Loaded "${trip.title}" into Planner!`, 'success');
    navigate('/planner');
  };

  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        setCollabIds((prev) =>
                          active ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        active
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      @{r.username}
                    </button>
                  );
                })}
              </div>

              <button
                type="submit"
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-orange-500 text-xs font-extrabold text-white hover:bg-orange-600 cursor-pointer"
              >
                <Plus className="h-4 w-4" /> Create Shared Trip
              </button>
            </form>

            {trips.map((trip) => (
              <article
                key={trip.id}
                className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-500">
                      Shared {trip.type}
                    </span>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {trip.title}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Co-editors:{' '}
                      {(trip.collaboratorProfiles || [])
                        .map((c) => `@${c.username}`)
                        .join(', ') || 'You'}
                    </p>
                  </div>
                  {(trip.stops || []).some((s) => s.lat && s.lng) && (
                    <button
                      type="button"
                      onClick={() => handleOpenTripInPlanner(trip)}
                      className="inline-flex items-center gap-1 rounded-xl bg-orange-500/15 px-3 py-1.5 text-[11px] font-bold text-orange-600 hover:bg-orange-500/25 dark:text-orange-400 cursor-pointer shrink-0"
                    >
                      <Compass className="h-3.5 w-3.5" /> Open in Planner
                    </button>
                  )}
                </div>

                <ul className="space-y-1.5">
                  {(trip.stops || []).map((st) => (
                    <li
                      key={st.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950"
                    >
                      <span className="flex items-center gap-1.5 font-semibold">
                        <MapPin className="h-3.5 w-3.5 text-orange-500" />
                        {st.name}
                        {st.addedBy && (
                          <span className="text-[10px] text-slate-400">by @{st.addedBy}</span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTripStop(trip.id, st.id)}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newStopInputs[trip.id] || ''}
                    onChange={(e) =>
                      setNewStopInputs((prev) => ({ ...prev, [trip.id]: e.target.value }))
                    }
                    placeholder="Add a stop to shared trip..."
                    className="h-9 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTripStop(trip.id)}
                    className="rounded-xl bg-slate-900 px-3 text-xs font-bold text-white dark:bg-orange-500 cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </article>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}

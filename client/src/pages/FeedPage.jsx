import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Compass,
  Flame,
  ImagePlus,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import PostCard from '../components/PostCard.jsx';
import { CardListSkeleton } from '../components/Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { apiRequest } from '../services/api.js';
import { uploadMediaFiles } from '../services/mediaService.js';
import { searchLocations } from '../services/placesService.js';
import { connectSocket } from '../services/socketService.js';

export default function FeedPage() {
  const { isAuthenticated } = useAuth();
  const { startLocation, showToast } = useRide();

  const [tab, setTab] = useState('explore'); // 'following' | 'explore'
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [mediaItems, setMediaItems] = useState([]);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [includeGps, setIncludeGps] = useState(false);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState([]);
  const [taggedPlace, setTaggedPlace] = useState(null);
  const [includeReview, setIncludeReview] = useState(false);
  const [rating, setRating] = useState(5);
  const [prosText, setProsText] = useState('');
  const [consText, setConsText] = useState('');
  const [bestTimeToVisit, setBestTimeToVisit] = useState('');
  const [roadCondition, setRoadCondition] = useState('');
  const [parking, setParking] = useState('');
  const [safetyTips, setSafetyTips] = useState('');
  const [publishing, setPublishing] = useState(false);

  const sentinelRef = useRef(null);

  const fetchFeed = async (offset = 0, append = false) => {
    if (append) setLoadingMore(true);
    else {
      setLoading(true);
      setError('');
    }
    try {
      const res = await apiRequest(
        `/posts?tab=${tab}&lat=${startLocation.lat}&lng=${startLocation.lng}&offset=${offset}&limit=8`
      );
      setPosts((prev) => (append ? [...prev, ...(res.posts || [])] : res.posts || []));
      setHasMore(Boolean(res.hasMore));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchFeed(0, false);
  }, [tab, startLocation.lat, startLocation.lng]);

  // Real-time new posts via Socket.IO
  useEffect(() => {
    const sock = connectSocket();
    const handler = (newPost) => {
      setPosts((prev) =>
        prev.some((p) => p.id === newPost.id) ? prev : [newPost, ...prev]
      );
    };
    sock.on('feed:new_post', handler);
    return () => sock.off('feed:new_post', handler);
  }, []);

  // Infinite scroll IntersectionObserver
  useEffect(() => {
    if (!hasMore || loadingMore || loading) return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          fetchFeed(posts.length, true);
        }
      },
      { rootMargin: '200px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadingMore, loading, posts.length]);

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadMediaFiles(files, {
        includeGps,
        onProgress: setUploadProgress,
      });
      setMediaItems((prev) => [...prev, ...uploaded].slice(0, 6));
      showToast('Media uploaded!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handlePlaceSearch = async (val) => {
    setPlaceQuery(val);
    if (val.trim().length < 2) {
      setPlaceResults([]);
      return;
    }
    try {
      const res = await searchLocations(val);
      setPlaceResults(res);
    } catch {
      setPlaceResults([]);
    }
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    if (!caption.trim()) return;
    setPublishing(true);
    try {
      const res = await apiRequest('/posts', {
        method: 'POST',
        body: JSON.stringify({
          caption,
          media: mediaItems,
          taggedPlace,
          review: includeReview
            ? {
                rating,
                pros: prosText.split(',').map((s) => s.trim()).filter(Boolean),
                cons: consText.split(',').map((s) => s.trim()).filter(Boolean),
                bestTimeToVisit,
                roadCondition,
                parking,
                safetyTips,
              }
            : null,
        }),
      });
      setPosts((prev) =>
        prev.some((p) => p.id === res.post.id) ? prev : [res.post, ...prev]
      );
      setComposerOpen(false);
      setCaption('');
      setMediaItems([]);
      setTaggedPlace(null);
      setIncludeReview(false);
      showToast('Ride post published!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 pb-24 sm:px-6">
      {/* Header + Create Post */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
            <Flame className="h-3.5 w-3.5" /> Rider Community
          </span>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Trail Feed
          </h1>
        </div>

        {isAuthenticated ? (
          <button
            type="button"
            onClick={() => setComposerOpen((o) => !o)}
            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-orange-500 px-5 text-sm font-extrabold text-white shadow-md shadow-orange-500/25 hover:bg-orange-600 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {composerOpen ? 'Close Composer' : 'Share a Ride'}
          </button>
        ) : (
          <Link
            to="/login"
            className="inline-flex h-10 items-center rounded-xl bg-orange-500 px-4 text-xs font-bold text-white"
          >
            Sign in to Post
          </Link>
        )}
      </div>

      {/* Tabs */}
      <div className="mt-5 grid grid-cols-2 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setTab('explore')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition cursor-pointer ${
            tab === 'explore'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Compass className="h-4 w-4 text-orange-500" />
          Nearby / Explore
        </button>
        <button
          type="button"
          onClick={() => setTab('following')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition cursor-pointer ${
            tab === 'following'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Users className="h-4 w-4 text-orange-500" />
          Following
        </button>
      </div>

      {/* Post Composer */}
      {composerOpen && (
        <form
          onSubmit={handlePublish}
          className="mt-5 rounded-3xl border border-orange-500/30 bg-white p-5 shadow-lg dark:bg-slate-900 space-y-4"
        >
          <textarea
            rows={3}
            required
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Share road conditions, sunrise stops, or #hashtags..."
            className="w-full rounded-2xl border border-slate-300 bg-slate-50 p-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />

          {/* Media Upload + EXIF GPS Strip Privacy Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <ImagePlus className="h-4 w-4 text-orange-500" />
              Add Photos / Short Videos
              <input
                type="file"
                multiple
                accept="image/*,video/mp4,video/webm"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeGps}
                onChange={(e) => setIncludeGps(e.target.checked)}
                className="h-4 w-4 rounded accent-orange-500"
              />
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>
                {includeGps ? 'Attach GPS coordinates' : 'EXIF GPS stripped (private)'}
              </span>
            </label>
          </div>

          {uploading && (
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full bg-orange-500 transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="text-[11px] font-semibold text-slate-500">Uploading {uploadProgress}%</p>
            </div>
          )}

          {mediaItems.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {mediaItems.map((m, idx) => (
                <div key={idx} className="relative h-20 w-24 overflow-hidden rounded-xl border border-slate-200">
                  {m.type === 'video' ? (
                    <video src={m.url} className="h-full w-full object-cover" />
                  ) : (
                    <img src={m.url} alt="" className="h-full w-full object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => setMediaItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Tag Place */}
          <div className="relative">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-orange-500 shrink-0" />
              <input
                type="text"
                value={taggedPlace ? taggedPlace.name : placeQuery}
                onChange={(e) => {
                  setTaggedPlace(null);
                  handlePlaceSearch(e.target.value);
                }}
                placeholder="Tag a place (optional, searches Nominatim)..."
                className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            {placeResults.length > 0 && !taggedPlace && (
              <ul className="absolute z-20 mt-1 w-full rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                {placeResults.map((r) => (
                  <li key={`${r.label}-${r.lat}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setTaggedPlace({
                          id: `place-${r.lat.toFixed(4)}-${r.lng.toFixed(4)}`,
                          name: r.label.split(',')[0],
                          category: 'viewpoint',
                          lat: r.lat,
                          lng: r.lng,
                        });
                        setPlaceResults([]);
                      }}
                      className="w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-orange-500/10 cursor-pointer"
                    >
                      {r.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Structured Review Toggle */}
          <div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={includeReview}
                onChange={(e) => setIncludeReview(e.target.checked)}
                className="h-4 w-4 rounded accent-orange-500"
              />
              <Star className="h-4 w-4 text-amber-400" />
              Include Structured Place Review (Rating, Pros/Cons, Road & Parking)
            </label>

            {includeReview && (
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="sm:col-span-2 flex items-center gap-2">
                  <span className="text-xs font-bold">Rating:</span>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button key={s} type="button" onClick={() => setRating(s)} className="cursor-pointer">
                      <Star
                        className={`h-5 w-5 ${
                          s <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-400'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={prosText}
                  onChange={(e) => setProsText(e.target.value)}
                  placeholder="Pros (comma separated)"
                  className="h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={consText}
                  onChange={(e) => setConsText(e.target.value)}
                  placeholder="Cons (comma separated)"
                  className="h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={bestTimeToVisit}
                  onChange={(e) => setBestTimeToVisit(e.target.value)}
                  placeholder="Best time (e.g., 6-8 AM)"
                  className="h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={roadCondition}
                  onChange={(e) => setRoadCondition(e.target.value)}
                  placeholder="Road condition"
                  className="h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={parking}
                  onChange={(e) => setParking(e.target.value)}
                  placeholder="Parking notes"
                  className="h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={safetyTips}
                  onChange={(e) => setSafetyTips(e.target.value)}
                  placeholder="Safety tips"
                  className="h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={publishing || uploading}
            className="h-11 w-full rounded-2xl bg-orange-500 text-sm font-extrabold text-white hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
          >
            {publishing ? 'Publishing...' : 'Publish Post'}
          </button>
        </form>
      )}

      {/* Feed List */}
      <div className="mt-5 space-y-4">
        {error ? (
          <div className="rounded-3xl border border-red-500/30 bg-red-500/10 p-6 text-center">
            <p className="text-sm font-bold text-red-600 dark:text-red-400">{error}</p>
            <button
              type="button"
              onClick={() => fetchFeed(0, false)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        ) : loading ? (
          <CardListSkeleton count={3} />
        ) : posts.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {tab === 'following'
                ? 'Follow riders in Explore to see their rides here'
                : 'No posts yet — share the first ride!'}
            </p>
          </div>
        ) : (
          posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              onUpdated={(updated) =>
                setPosts((prev) => prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)))
              }
              onDeleted={(id) => setPosts((prev) => prev.filter((item) => item.id !== id))}
            />
          ))
        )}

        {hasMore && (
          <div ref={sentinelRef} className="py-4 text-center">
            {loadingMore ? (
              <CardListSkeleton count={1} />
            ) : (
              <button
                type="button"
                onClick={() => fetchFeed(posts.length, true)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Load more posts
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

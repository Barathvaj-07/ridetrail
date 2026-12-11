import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BookmarkPlus,
  CloudRain,
  Gift,
  MapPin,
  Navigation,
  Star,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import PostCard from '../components/PostCard.jsx';
import RideMap from '../components/RideMap.jsx';
import SuggestToRiderModal from '../components/SuggestToRiderModal.jsx';
import { CardListSkeleton } from '../components/Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { getPlaceDetail } from '../services/placesService.js';
import { getWeatherForLocation } from '../services/weatherService.js';

export default function PlaceDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated, addToWishlist } = useAuth();
  const { startLocation, setActiveRouteTarget, showToast } = useRide();

  const [detail, setDetail] = useState(null);
  const [posts, setPosts] = useState([]);
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [suggestOpen, setSuggestOpen] = useState(false);

  const qName = searchParams.get('name') || '';
  const qLat = searchParams.get('lat');
  const qLng = searchParams.get('lng');
  const qCat = searchParams.get('category') || 'viewpoint';

  useEffect(() => {
    setLoading(true);
    getPlaceDetail(id, { name: qName, lat: qLat, lng: qLng, category: qCat })
      .then(async (res) => {
        setDetail(res.place);
        setPosts(res.posts || []);
        if (res.place?.lat && res.place?.lng) {
          getWeatherForLocation(res.place.lat, res.place.lng)
            .then(setWeather)
            .catch(() => {});
        }
      })
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [id, qName, qLat, qLng, qCat]);

  const handlePlanRideHere = () => {
    if (!detail?.lat || !detail?.lng) return;
    setActiveRouteTarget({
      title: `Ride to ${detail.name}`,
      waypoints: [startLocation, { id: detail.id, name: detail.name, lat: detail.lat, lng: detail.lng }],
    });
    navigate('/routes');
  };

  const handleWishlist = async () => {
    if (!isAuthenticated) {
      showToast('Sign in to add places to your wishlist', 'info');
      navigate('/login');
      return;
    }
    try {
      await addToWishlist({
        placeId: detail.id,
        name: detail.name,
        category: detail.category,
        lat: detail.lat,
        lng: detail.lng,
        photo: detail.heroPhoto || '',
      });
      showToast('Added to Wishlist!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <CardListSkeleton count={3} />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-slate-500">
        Place not found.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 pb-24 sm:px-6 space-y-6">
      {/* Hero Banner */}
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {detail.heroPhoto && (
          <img
            src={detail.heroPhoto}
            alt={detail.name}
            className="h-56 sm:h-72 w-full object-cover"
          />
        )}
        <div className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-3 py-1 text-xs font-extrabold uppercase text-orange-600 dark:text-orange-400">
                <MapPin className="h-3.5 w-3.5" /> {detail.category}
              </span>
              <h1 className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                {detail.name}
              </h1>
              {detail.avgRating && (
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-amber-500">
                  <Star className="h-4 w-4 fill-amber-400" />
                  {detail.avgRating} / 5 ({detail.reviewCount} rider reviews)
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleWishlist}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-white cursor-pointer"
              >
                <BookmarkPlus className="h-4 w-4 text-orange-500" /> Wishlist
              </button>
              <button
                type="button"
                onClick={() => setSuggestOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-white cursor-pointer"
              >
                <Gift className="h-4 w-4 text-orange-500" /> Suggest to Rider
              </button>
              {detail.lat && detail.lng && (
                <button
                  type="button"
                  onClick={handlePlanRideHere}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-extrabold text-white hover:bg-orange-600 cursor-pointer"
                >
                  <Navigation className="h-4 w-4" /> Route Here
                </button>
              )}
            </div>
          </div>

          {detail.description && (
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {detail.description}
            </p>
          )}

          {weather?.current && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300">
              <CloudRain className="h-4 w-4" />
              Current Weather: {weather.current.temperatureC}°C • {weather.current.condition} • Wind{' '}
              {weather.current.windKmh} km/h
            </div>
          )}
        </div>
      </section>

      {/* Pros & Cons Summary + Map */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Community Pros & Cons
          </h2>
          {detail.pros?.length === 0 && detail.cons?.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No structured rider reviews for this spot yet. Tag it in a Feed post to add the first review!
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <div>
                <h3 className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <ThumbsUp className="h-3.5 w-3.5" /> Rider Pros
                </h3>
                <ul className="mt-2 space-y-1 text-slate-600 dark:text-slate-300">
                  {detail.pros.map((p, i) => (
                    <li key={i}>• {p}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <ThumbsDown className="h-3.5 w-3.5" /> Watch-outs
                </h3>
                <ul className="mt-2 space-y-1 text-slate-600 dark:text-slate-300">
                  {detail.cons.map((c, i) => (
                    <li key={i}>• {c}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {detail.photos?.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Recent Community Photos
              </h3>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {detail.photos.slice(0, 6).map((url, idx) => (
                  <img
                    key={idx}
                    src={url}
                    alt={`${detail.name} community ${idx + 1}`}
                    className="h-20 w-full rounded-xl object-cover"
                  />
                ))}
              </div>
            </div>
          )}
        </section>

        {detail.lat && detail.lng && (
          <RideMap
            center={[detail.lat, detail.lng]}
            stops={[detail]}
            className="h-72 w-full rounded-3xl"
          />
        )}
      </div>

      {/* Community Posts for this Place */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Rider Posts & Reviews ({posts.length})
        </h2>
        {posts.length === 0 ? (
          <p className="text-sm text-slate-500">No posts tagged at this spot yet.</p>
        ) : (
          posts.map((p) => <PostCard key={p.id} post={p} />)
        )}
      </section>

      {suggestOpen && (
        <SuggestToRiderModal
          itemType="place"
          itemData={detail}
          onClose={() => setSuggestOpen(false)}
        />
      )}
    </div>
  );
}

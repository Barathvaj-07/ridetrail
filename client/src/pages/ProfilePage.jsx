import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Bike,
  CheckCircle2,
  Edit3,
  Flag,
  Lock,
  MapPin,
  MessageCircle,
  ShieldBan,
  Star,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import PostCard from '../components/PostCard.jsx';
import { CardListSkeleton } from '../components/Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { apiRequest } from '../services/api.js';
import { uploadMediaFiles } from '../services/mediaService.js';
import { formatDistance, formatDuration } from '../utils/geo.js';

export default function ProfilePage() {
  const { username } = useParams();
  const navigate = useNavigate();
  const { user, setUser, isAuthenticated, preferences } = useAuth();
  const { showToast } = useRide();

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('posts');

  // Edit profile modal state
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);

  const loadProfile = () => {
    setLoading(true);
    setError('');
    apiRequest(`/users/profile/${encodeURIComponent(username || 'me')}`)
      .then((res) => {
        setProfile(res.profile);
        setPosts(res.posts || []);
        setReviews(res.reviews || []);
        setEditForm({
          name: res.profile.name,
          username: res.profile.username,
          bio: res.profile.bio || '',
          homeCity: res.profile.homeCity || '',
          bikeType: res.profile.bikeType || '',
          avatar: res.profile.avatar || '',
          coverPhoto: res.profile.coverPhoto || '',
          privacy: res.profile.privacy || 'public',
          showVisitedPlaces: res.profile.showVisitedPlaces !== false,
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProfile();
  }, [username]);

  const handleFollowToggle = async () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiRequest(`/users/${profile.id}/follow`, { method: 'POST' });
      setProfile((prev) => ({
        ...prev,
        isFollowing: res.isFollowing,
        stats: { ...prev.stats, followersCount: res.followersCount },
      }));
      showToast(res.isFollowing ? `Following @${profile.username}` : 'Unfollowed', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleMessage = async () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiRequest('/chats', {
        method: 'POST',
        body: JSON.stringify({ type: 'dm', targetUserId: profile.id }),
      });
      navigate(`/messages?chat=${res.chat.id}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleBlock = async () => {
    if (!isAuthenticated) return;
    try {
      await apiRequest(`/users/${profile.id}/block`, { method: 'POST' });
      showToast(`Updated block status for @${profile.username}`, 'info');
      navigate('/feed');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleReport = async () => {
    if (!isAuthenticated) return;
    try {
      await apiRequest(`/users/${profile.id}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Reported from rider profile' }),
      });
      showToast('Profile reported for moderation review.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleImageUpload = async (field, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const [uploaded] = await uploadMediaFiles([file], { includeGps: false });
      setEditForm((prev) => ({ ...prev, [field]: uploaded.url }));
      showToast('Image uploaded!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest('/users/profile', {
        method: 'PUT',
        body: JSON.stringify(editForm),
      });
      setUser(res.user);
      setEditOpen(false);
      showToast('Profile updated!', 'success');
      if (res.user.username !== username) {
        navigate(`/profile/${res.user.username}`, { replace: true });
      } else {
        loadProfile();
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <CardListSkeleton count={3} />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
          {error || 'Rider profile not found'}
        </p>
        <Link to="/feed" className="mt-4 inline-block text-sm font-bold text-orange-500">
          Back to Feed
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 pb-24 sm:px-6 space-y-6">
      {/* Cover + Profile Header */}
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="relative h-40 sm:h-52 bg-gradient-to-r from-slate-900 via-orange-950 to-slate-900">
          {profile.coverPhoto && (
            <img
              src={profile.coverPhoto}
              alt="Cover"
              className="h-full w-full object-cover opacity-85"
            />
          )}
        </div>

        <div className="px-5 pb-6 sm:px-6">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <div className="h-24 w-24 overflow-hidden rounded-3xl border-4 border-white bg-orange-500/20 shadow-lg dark:border-slate-900 flex items-center justify-center font-display text-3xl font-extrabold text-orange-500">
                {profile.avatar ? (
                  <img
                    src={profile.avatar}
                    alt={profile.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  profile.name[0]
                )}
              </div>
              <div className="pt-2">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                  {profile.name}
                </h1>
                <p className="text-xs sm:text-sm font-semibold text-orange-600 dark:text-orange-400">
                  @{profile.username}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile.isSelf ? (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5 text-orange-500" /> Edit Profile
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleFollowToggle}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition cursor-pointer ${
                      profile.isFollowing
                        ? 'border border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
                        : 'bg-orange-500 text-white hover:bg-orange-600'
                    }`}
                  >
                    {profile.isFollowing ? (
                      <>
                        <UserCheck className="h-4 w-4 text-emerald-500" /> Following
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-4 w-4" /> Follow
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleMessage}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white cursor-pointer"
                  >
                    <MessageCircle className="h-4 w-4 text-orange-500" /> Message
                  </button>
                  <button
                    type="button"
                    onClick={handleReport}
                    className="rounded-xl p-2 text-slate-400 hover:text-amber-500 cursor-pointer"
                    title="Report rider"
                  >
                    <Flag className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleBlock}
                    className="rounded-xl p-2 text-slate-400 hover:text-red-500 cursor-pointer"
                    title="Block rider"
                  >
                    <ShieldBan className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {profile.bio && (
            <p className="mt-4 text-sm text-slate-700 dark:text-slate-300">{profile.bio}</p>
          )}

          <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Bike className="h-4 w-4 text-orange-500" /> {profile.bikeType}
            </span>
            {profile.homeCity && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4 text-emerald-500" /> {profile.homeCity}
              </span>
            )}
            {profile.privacy !== 'public' && (
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3.5 w-3.5" /> {profile.privacy} profile
              </span>
            )}
          </div>

          {/* Stats Strip */}
          <div className="mt-5 grid grid-cols-5 gap-2 border-t border-slate-100 pt-4 text-center dark:border-slate-800">
            <div>
              <strong className="block font-display text-base sm:text-lg text-slate-900 dark:text-white">
                {formatDistance(profile.stats?.totalKm || 0, preferences.units)}
              </strong>
              <span className="text-[11px] text-slate-500">Ridden</span>
            </div>
            <div>
              <strong className="block font-display text-base sm:text-lg text-slate-900 dark:text-white">
                {profile.stats?.placesVisitedCount || 0}
              </strong>
              <span className="text-[11px] text-slate-500">Visited</span>
            </div>
            <div>
              <strong className="block font-display text-base sm:text-lg text-slate-900 dark:text-white">
                {profile.stats?.postsCount || 0}
              </strong>
              <span className="text-[11px] text-slate-500">Posts</span>
            </div>
            <div>
              <strong className="block font-display text-base sm:text-lg text-slate-900 dark:text-white">
                {profile.stats?.followersCount || 0}
              </strong>
              <span className="text-[11px] text-slate-500">Followers</span>
            </div>
            <div>
              <strong className="block font-display text-base sm:text-lg text-slate-900 dark:text-white">
                {profile.stats?.followingCount || 0}
              </strong>
              <span className="text-[11px] text-slate-500">Following</span>
            </div>
          </div>
        </div>
      </section>

      {!profile.canViewContent ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <Lock className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 font-display text-lg font-bold text-slate-900 dark:text-white">
            This rider&apos;s activity is {profile.privacy}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Follow @{profile.username} to view their ride posts and logbook.
          </p>
        </div>
      ) : (
        <>
          {/* Tabs */}
          <div className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-3 dark:border-slate-800">
            {[
              { id: 'posts', label: `Posts (${posts.length})` },
              { id: 'visited', label: `Visited Places (${(profile.visitedPlaces || []).length})` },
              { id: 'routes', label: `Saved Routes (${(profile.savedRoutes || []).length})` },
              { id: 'reviews', label: `Reviews (${reviews.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`shrink-0 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
                  tab === t.id
                    ? 'bg-orange-500 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'posts' && (
            <div className="space-y-4">
              {posts.length === 0 ? (
                <p className="text-sm text-slate-500">No ride posts yet.</p>
              ) : (
                posts.map((p) => (
                  <PostCard
                    key={p.id}
                    post={{ ...p, author: profile }}
                    onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
                  />
                ))
              )}
            </div>
          )}

          {tab === 'visited' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {profile.showVisitedPlaces === false && !profile.isSelf ? (
                <p className="text-sm text-slate-500">This rider hides their visited places.</p>
              ) : (profile.visitedPlaces || []).length === 0 ? (
                <p className="text-sm text-slate-500">No visited places recorded yet.</p>
              ) : (
                profile.visitedPlaces.map((vp) => (
                  <div
                    key={vp.placeId}
                    className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Visited
                      </span>
                      <span className="text-xs text-amber-500 font-bold flex items-center gap-1">
                        <Star className="h-3.5 w-3.5 fill-amber-400" /> {vp.rating}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                      {vp.name}
                    </h3>
                    {vp.notes && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{vp.notes}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'routes' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {(profile.savedRoutes || []).map((r) => (
                <div
                  key={r.id}
                  className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="text-[11px] font-bold uppercase text-orange-500">
                    {r.routeType}
                  </span>
                  <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                    {r.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatDistance(r.distanceKm, preferences.units)} •{' '}
                    {formatDuration(r.durationMin)}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === 'reviews' && (
            <div className="space-y-4">
              {reviews.length === 0 ? (
                <p className="text-sm text-slate-500">No structured spot reviews yet.</p>
              ) : (
                reviews.map((p) => <PostCard key={p.id} post={{ ...p, author: profile }} />)
              )}
            </div>
          )}
        </>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Edit Profile & Privacy
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="block">
                <span className="font-bold">Avatar Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('avatar', e)}
                  className="mt-1 block w-full text-xs"
                />
              </label>
              <label className="block">
                <span className="font-bold">Cover Photo Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('coverPhoto', e)}
                  className="mt-1 block w-full text-xs"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold">Display Name</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-bold">@username</label>
                <input
                  type="text"
                  required
                  value={editForm.username}
                  onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold">Bio</label>
              <textarea
                rows={2}
                value={editForm.bio}
                onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold">Motorcycle Model</label>
                <input
                  type="text"
                  value={editForm.bikeType}
                  onChange={(e) => setEditForm({ ...editForm, bikeType: e.target.value })}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-bold">Home City</label>
                <input
                  type="text"
                  value={editForm.homeCity}
                  onChange={(e) => setEditForm({ ...editForm, homeCity: e.target.value })}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold">Profile Privacy</label>
                <select
                  value={editForm.privacy}
                  onChange={(e) => setEditForm({ ...editForm, privacy: e.target.value })}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="public">Public</option>
                  <option value="followers">Followers Only</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <label className="flex items-center gap-2 pt-5 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.showVisitedPlaces}
                  onChange={(e) =>
                    setEditForm({ ...editForm, showVisitedPlaces: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-orange-500"
                />
                Show Visited Places
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="h-11 w-full rounded-2xl bg-orange-500 text-sm font-extrabold text-white hover:bg-orange-600 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

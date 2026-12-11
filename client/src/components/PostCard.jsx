import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Check,
  Edit3,
  Flag,
  Gift,
  Heart,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Route,
  Send,
  Share2,
  ShieldBan,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { apiRequest } from '../services/api.js';
import SuggestToRiderModal from './SuggestToRiderModal.jsx';

export default function PostCard({ post, onUpdated, onDeleted }) {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useRide();

  const [likes, setLikes] = useState(post.likes || []);
  const [savedBy, setSavedBy] = useState(post.savedBy || []);
  const [sharesCount, setSharesCount] = useState(post.sharesCount || 0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  // Edit post state
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption);
  const [savingEdit, setSavingEdit] = useState(false);

  // Share to chat modal state
  const [shareChatOpen, setShareChatOpen] = useState(false);
  const [chats, setChats] = useState([]);

  const isLiked = user && likes.includes(user.id);
  const isSaved = user && savedBy.includes(user.id);
  const isAuthor = user && user.id === post.authorId;

  const requireLogin = () => {
    showToast('Sign in to interact with rider posts.', 'info');
    navigate('/login');
  };

  const handleLike = async () => {
    if (!isAuthenticated) return requireLogin();
    try {
      const res = await apiRequest(`/posts/${post.id}/like`, { method: 'POST' });
      setLikes(res.likes);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSave = async () => {
    if (!isAuthenticated) return requireLogin();
    try {
      const res = await apiRequest(`/posts/${post.id}/save`, { method: 'POST' });
      setSavedBy(res.savedBy);
      showToast(res.savedBy.includes(user.id) ? 'Saved post' : 'Removed from saved', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/post/${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `RideTrail post by ${post.author?.name || 'Rider'}`,
          text: post.caption.slice(0, 120),
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Post link copied to clipboard!', 'success');
      }
      if (isAuthenticated) {
        const res = await apiRequest(`/posts/${post.id}/share`, { method: 'POST' });
        setSharesCount(res.sharesCount);
      }
    } catch {
      // User cancelled native share
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editCaption.trim()) return;
    setSavingEdit(true);
    try {
      const res = await apiRequest(`/posts/${post.id}`, {
        method: 'PUT',
        body: JSON.stringify({ caption: editCaption }),
      });
      setEditing(false);
      onUpdated?.(res.post);
      showToast('Post updated!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const openShareToChat = async () => {
    if (!isAuthenticated) return requireLogin();
    setShareChatOpen(true);
    try {
      const res = await apiRequest('/chats');
      setChats(res.chats || []);
    } catch {
      setChats([]);
    }
  };

  const handleSendPostToChat = async (chatId) => {
    try {
      await apiRequest(`/chats/${chatId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'post',
          text: `Shared a ride post by @${post.author?.username || 'rider'}`,
          payload: {
            id: post.id,
            caption: post.caption.slice(0, 140),
            authorName: post.author?.name || 'Rider',
            photo: post.media?.[0]?.url || '',
          },
        }),
      });
      await apiRequest(`/posts/${post.id}/share`, { method: 'POST' }).then((r) =>
        setSharesCount(r.sharesCount)
      );
      setShareChatOpen(false);
      showToast('Post shared to chat!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    setMenuOpen(false);
    try {
      await apiRequest(`/posts/${post.id}`, { method: 'DELETE' });
      showToast('Post deleted', 'success');
      onDeleted?.(post.id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleReport = async () => {
    setMenuOpen(false);
    if (!isAuthenticated) return requireLogin();
    try {
      await apiRequest(`/posts/${post.id}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Reported from community feed' }),
      });
      showToast('Post reported for moderation review.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleBlockAuthor = async () => {
    setMenuOpen(false);
    if (!isAuthenticated) return requireLogin();
    try {
      await apiRequest(`/users/${post.authorId}/block`, { method: 'POST' });
      showToast(`Blocked @${post.author?.username || 'user'}`, 'info');
      onDeleted?.(post.id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const authorUsername = post.author?.username || post.authorId;

  return (
    <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {/* Author Header */}
      <div className="flex items-start justify-between gap-3">
        <Link to={`/profile/${authorUsername}`} className="flex items-center gap-3 min-w-0">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-orange-500/20 flex items-center justify-center font-bold text-orange-600">
            {post.author?.avatar ? (
              <img
                src={post.author.avatar}
                alt={post.author.name}
                className="h-full w-full object-cover"
              />
            ) : (
              (post.author?.name || 'R')[0]
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {post.author?.name || 'Rider'}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">@{authorUsername}</span>
            </div>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {post.author?.bikeType || 'Motorcycle'} •{' '}
              {new Date(post.createdAt).toLocaleDateString()}
            </p>
          </div>
        </Link>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Post options"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 z-20 mt-1 w-44 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              {isAuthor ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setEditCaption(post.caption);
                      setEditing(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-orange-500" /> Edit Post
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete Post
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleReport}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5 text-amber-500" /> Report Post
                  </button>
                  <button
                    type="button"
                    onClick={handleBlockAuthor}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <ShieldBan className="h-3.5 w-3.5" /> Block @{authorUsername}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Place & Route Badges */}
      {(post.taggedPlace?.name || post.routeSummary?.name) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {post.taggedPlace?.name && (
            <Link
              to={`/place/${encodeURIComponent(
                post.taggedPlace.id || post.taggedPlace.name
              )}?name=${encodeURIComponent(post.taggedPlace.name)}&lat=${
                post.taggedPlace.lat || ''
              }&lng=${post.taggedPlace.lng || ''}&category=${encodeURIComponent(
                post.taggedPlace.category || 'viewpoint'
              )}`}
              className="inline-flex items-center gap-1 rounded-full bg-orange-500/12 px-3 py-1 text-xs font-bold text-orange-600 hover:bg-orange-500/20 dark:text-orange-400"
            >
              <MapPin className="h-3.5 w-3.5" />
              {post.taggedPlace.name}
            </Link>
          )}
          {post.routeSummary?.name && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Route className="h-3.5 w-3.5 text-emerald-500" />
              {post.routeSummary.name}
              {post.routeSummary.distanceKm ? ` (${post.routeSummary.distanceKm} km)` : ''}
            </span>
          )}
        </div>
      )}

      {/* Caption & Hashtags (or Inline Edit Form) */}
      {editing ? (
        <form onSubmit={handleSaveEdit} className="mt-3 space-y-2">
          <textarea
            rows={3}
            value={editCaption}
            onChange={(e) => setEditCaption(e.target.value)}
            className="w-full rounded-2xl border border-orange-500/50 bg-slate-50 p-3 text-sm text-slate-900 focus:outline-none dark:bg-slate-950 dark:text-white"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold dark:border-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-xl bg-orange-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
            >
              {savingEdit ? 'Saving...' : 'Save Edit'}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-3 whitespace-pre-line text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
          {post.caption}
        </p>
      )}
      {post.hashtags?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {post.hashtags.map((tag) => (
            <span key={tag} className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              #{tag}
            </span>
          ))}
        </div>
      )}

      {/* Media Grid */}
      {post.media?.length > 0 && (
        <div
          className={`mt-3 grid gap-2 ${
            post.media.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          {post.media.map((m, idx) =>
            m.type === 'video' ? (
              <video
                key={idx}
                src={m.url}
                controls
                playsInline
                className="max-h-80 w-full rounded-2xl bg-black object-cover"
              />
            ) : (
              <img
                key={idx}
                src={m.url}
                alt={`Ride media ${idx + 1}`}
                loading="lazy"
                className="max-h-80 w-full rounded-2xl object-cover border border-slate-100 dark:border-slate-800"
              />
            )
          )}
        </div>
      )}

      {/* Structured Place Review Card */}
      {post.review?.rating && (
        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Rider Spot Review
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-extrabold text-amber-600 dark:text-amber-400">
              <Star className="h-3.5 w-3.5 fill-amber-400" /> {post.review.rating}/5
            </span>
          </div>

          <div className="mt-2.5 grid gap-3 sm:grid-cols-2 text-xs">
            {post.review.pros?.length > 0 && (
              <div>
                <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                  <ThumbsUp className="h-3.5 w-3.5" /> Pros
                </span>
                <ul className="mt-1 space-y-0.5 text-slate-600 dark:text-slate-300">
                  {post.review.pros.map((pr, i) => (
                    <li key={i} className="flex items-start gap-1">
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500 mt-0.5" />
                      {pr}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {post.review.cons?.length > 0 && (
              <div>
                <span className="inline-flex items-center gap-1 font-bold text-rose-600 dark:text-rose-400">
                  <ThumbsDown className="h-3.5 w-3.5" /> Cons
                </span>
                <ul className="mt-1 space-y-0.5 text-slate-600 dark:text-slate-300">
                  {post.review.cons.map((cn, i) => (
                    <li key={i}>• {cn}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            {post.review.bestTimeToVisit && (
              <span className="rounded-lg bg-white px-2.5 py-1 dark:bg-slate-900">
                Best time: <strong>{post.review.bestTimeToVisit}</strong>
              </span>
            )}
            {post.review.roadCondition && (
              <span className="rounded-lg bg-white px-2.5 py-1 dark:bg-slate-900">
                Road: <strong>{post.review.roadCondition}</strong>
              </span>
            )}
            {post.review.parking && (
              <span className="rounded-lg bg-white px-2.5 py-1 dark:bg-slate-900">
                Parking: <strong>{post.review.parking}</strong>
              </span>
            )}
          </div>
          {post.review.safetyTips && (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
              ⚠️ Safety: {post.review.safetyTips}
            </p>
          )}
        </div>
      )}

      {/* Actions Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={handleLike}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
              isLiked
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-red-500 text-red-500' : ''}`} />
            {likes.length}
          </button>

          <Link
            to={`/post/${post.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <MessageCircle className="h-4 w-4" />
            {post.commentsCount ?? 0}
          </Link>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            {sharesCount > 0 ? sharesCount : 'Share'}
          </button>

          <button
            type="button"
            onClick={openShareToChat}
            className="inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            title="Send post to chat"
          >
            <Send className="h-3.5 w-3.5 text-orange-500" />
            <span className="hidden sm:inline">Chat</span>
          </button>

          <button
            type="button"
            onClick={() => setSuggestOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-orange-600 hover:bg-orange-500/10 dark:text-orange-400 cursor-pointer"
            title="Suggest to a rider"
          >
            <Gift className="h-4 w-4" />
            <span className="hidden sm:inline">Suggest</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleSave}
          className={`inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
            isSaved
              ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
              : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
          aria-label="Bookmark post"
        >
          <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-orange-500 text-orange-500' : ''}`} />
        </button>
      </div>

      {shareChatOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Share Post to Chat</h3>
              <button
                type="button"
                onClick={() => setShareChatOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {chats.length === 0 ? (
              <p className="text-xs text-slate-500">
                No active chats yet. Start one on the{' '}
                <Link to="/messages" className="text-orange-500 font-bold underline">
                  Messages
                </Link>{' '}
                page.
              </p>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto">
                {chats.map((c) => {
                  const other = (c.memberProfiles || []).find((m) => m.id !== user?.id);
                  const label =
                    c.type === 'group'
                      ? c.name || 'Ride Crew'
                      : other
                      ? `${other.name} (@${other.username})`
                      : 'Direct Chat';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSendPostToChat(c.id)}
                      className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-left text-xs font-bold hover:border-orange-500 dark:border-slate-800 cursor-pointer"
                    >
                      <span className="truncate">{label}</span>
                      <Send className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {suggestOpen && (
        <SuggestToRiderModal
          itemType={post.taggedPlace?.name ? 'place' : 'post'}
          itemData={
            post.taggedPlace?.name
              ? {
                  ...post.taggedPlace,
                  photo: post.media?.[0]?.url || '',
                }
              : {
                  id: post.id,
                  name: `Post by @${authorUsername}`,
                  caption: post.caption,
                }
          }
          onClose={() => setSuggestOpen(false)}
        />
      )}
    </article>
  );
}

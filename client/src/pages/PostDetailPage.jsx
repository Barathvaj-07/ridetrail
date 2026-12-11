import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CornerDownRight, Flag, Heart, Send } from 'lucide-react';
import PostCard from '../components/PostCard.jsx';
import { CardListSkeleton } from '../components/Skeletons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { apiRequest } from '../services/api.js';
import { connectSocket } from '../services/socketService.js';

export default function PostDetailPage() {
  const { id } = useParams();
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useRide();

  const [post, setPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest(`/posts/${id}`)
      .then((res) => {
        setPost(res.post);
        setComments(res.comments || []);
      })
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    const sock = connectSocket();
    const handler = (c) => {
      if (c.postId === id) {
        setComments((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c]));
      }
    };
    sock.on('post:comment', handler);
    return () => sock.off('post:comment', handler);
  }, [id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      const res = await apiRequest(`/posts/${id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ text, parentId: replyTo?.id || null }),
      });
      setComments((prev) =>
        prev.some((x) => x.id === res.comment.id) ? prev : [...prev, res.comment]
      );
      setText('');
      setReplyTo(null);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const handleLikeComment = async (commentId) => {
    if (!isAuthenticated) return showToast('Sign in to like comments.', 'info');
    try {
      const res = await apiRequest(`/posts/${id}/comments/${commentId}/like`, { method: 'POST' });
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, likes: res.likes } : c))
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleReportComment = async (commentId) => {
    if (!isAuthenticated) return showToast('Sign in to report comments.', 'info');
    try {
      await apiRequest(`/posts/${id}/comments/${commentId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Reported comment' }),
      });
      showToast('Comment reported for review.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const topLevel = comments.filter((c) => !c.parentId);
  const repliesByParent = comments.reduce((acc, c) => {
    if (c.parentId) {
      acc[c.parentId] = acc[c.parentId] || [];
      acc[c.parentId].push(c);
    }
    return acc;
  }, {});

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-24 sm:px-6 space-y-5">
      <Link
        to="/feed"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-orange-600 dark:text-slate-300"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Feed
      </Link>

      {loading ? (
        <CardListSkeleton count={2} />
      ) : !post ? (
        <p className="text-sm text-slate-500">Post not found.</p>
      ) : (
        <>
          <PostCard
            post={post}
            onUpdated={(updated) => setPost((prev) => ({ ...prev, ...updated }))}
          />

          <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Comments ({comments.length})
            </h2>

            {isAuthenticated ? (
              <form onSubmit={handleSubmit} className="mt-3 space-y-2">
                {replyTo && (
                  <div className="flex items-center justify-between rounded-xl bg-orange-500/10 px-3 py-1.5 text-xs text-orange-700 dark:text-orange-300">
                    <span>Replying to @{replyTo.author?.username || 'rider'}</span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Add a road tip or comment..."
                    className="h-11 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </form>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                <Link to="/login" className="font-bold text-orange-500 underline">
                  Sign in
                </Link>{' '}
                to join the discussion.
              </p>
            )}

            <div className="mt-5 space-y-3">
              {topLevel.map((c) => {
                const liked = user && (c.likes || []).includes(user.id);
                return (
                  <div key={c.id} className="space-y-2">
                    <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="flex items-center justify-between text-xs">
                        <Link
                          to={`/profile/${c.author?.username || c.authorId}`}
                          className="font-bold text-slate-900 dark:text-white"
                        >
                          {c.author?.name || 'Rider'}{' '}
                          <span className="font-normal text-slate-500">@{c.author?.username}</span>
                        </Link>
                        <span className="text-[11px] text-slate-400">
                          {new Date(c.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{c.text}</p>
                      <div className="mt-2 flex items-center gap-3 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => handleLikeComment(c.id)}
                          className={`inline-flex items-center gap-1 cursor-pointer ${
                            liked ? 'text-red-500' : 'text-slate-500 hover:text-red-500'
                          }`}
                        >
                          <Heart className={`h-3 w-3 ${liked ? 'fill-red-500' : ''}`} />
                          {(c.likes || []).length}
                        </button>
                        {isAuthenticated && (
                          <button
                            type="button"
                            onClick={() => setReplyTo(c)}
                            className="text-orange-600 dark:text-orange-400 cursor-pointer"
                          >
                            Reply
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleReportComment(c.id)}
                          className="text-slate-400 hover:text-amber-500 cursor-pointer"
                          title="Report comment"
                        >
                          <Flag className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {(repliesByParent[c.id] || []).map((rep) => {
                      const repLiked = user && (rep.likes || []).includes(user.id);
                      return (
                        <div
                          key={rep.id}
                          className="ml-6 flex items-start gap-2 rounded-2xl border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40"
                        >
                          <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
                          <div className="flex-1 text-xs">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {rep.author?.name || 'Rider'}
                            </span>{' '}
                            <span className="text-slate-500">@{rep.author?.username}</span>
                            <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-200">{rep.text}</p>
                            <div className="mt-1.5 flex items-center gap-3 text-[11px] font-bold">
                              <button
                                type="button"
                                onClick={() => handleLikeComment(rep.id)}
                                className={`inline-flex items-center gap-1 cursor-pointer ${
                                  repLiked ? 'text-red-500' : 'text-slate-500 hover:text-red-500'
                                }`}
                              >
                                <Heart className={`h-3 w-3 ${repLiked ? 'fill-red-500' : ''}`} />
                                {(rep.likes || []).length}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReportComment(rep.id)}
                                className="text-slate-400 hover:text-amber-500 cursor-pointer"
                              >
                                <Flag className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

import express from 'express';
import { CommentRepo, NotificationRepo, PostRepo, ReportRepo, UserRepo } from '../db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { broadcastEvent, emitToUser } from '../realtime.js';
import { moderateText } from '../utils/moderation.js';

const router = express.Router();

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function hydratePosts(posts) {
  const users = await UserRepo.getAll();
  const userMap = new Map(users.map((u) => [u.id, UserRepo.publicProfile(u)]));
  const allComments = await CommentRepo.find({}, { limit: 1000 });
  const commentCounts = new Map();
  for (const c of allComments) {
    commentCounts.set(c.postId, (commentCounts.get(c.postId) || 0) + 1);
  }

  return posts.map((p) => ({
    ...p,
    author: userMap.get(p.authorId) || null,
    commentsCount: commentCounts.get(p.id) || 0,
  }));
}

// GET /api/posts?tab=explore|following&lat=&lng=&offset=0&limit=8
router.get('/', optionalAuth, async (req, res) => {
  try {
    const tab = req.query.tab === 'following' ? 'following' : 'explore';
    const lat = req.query.lat ? Number(req.query.lat) : null;
    const lng = req.query.lng ? Number(req.query.lng) : null;
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(25, Math.max(1, Number(req.query.limit) || 8));

    const viewer = req.userId ? await UserRepo.findById(req.userId) : null;
    const blocked = new Set(viewer?.blockedUsers || []);
    const followingSet = new Set(viewer?.following || []);

    const users = await UserRepo.getAll();
    const userById = new Map(users.map((u) => [u.id, u]));

    let posts = await PostRepo.find({}, { limit: 300 });

    posts = posts.filter((p) => {
      if (blocked.has(p.authorId)) return false;
      const author = userById.get(p.authorId);
      if (!author) return false;
      if ((author.blockedUsers || []).includes(req.userId)) return false;
      if (author.privacy === 'private' && author.id !== req.userId) return false;
      if (author.privacy === 'followers' && author.id !== req.userId && !(author.followers || []).includes(req.userId)) {
        return false;
      }
      if (tab === 'following') {
        return author.id === req.userId || followingSet.has(author.id);
      }
      return true;
    });

    if (tab === 'explore' && Number.isFinite(lat) && Number.isFinite(lng)) {
      posts = posts
        .map((p) => {
          const dist =
            p.taggedPlace?.lat && p.taggedPlace?.lng
              ? haversineKm(lat, lng, p.taggedPlace.lat, p.taggedPlace.lng)
              : 9999;
          return { ...p, distanceKm: dist < 9000 ? Math.round(dist * 10) / 10 : null };
        })
        .sort((a, b) => {
          const aScore = (a.distanceKm ?? 500) * 0.4;
          const bScore = (b.distanceKm ?? 500) * 0.4;
          if (Math.abs(aScore - bScore) > 15) return aScore - bScore;
          return String(b.createdAt).localeCompare(String(a.createdAt));
        });
    }

    const total = posts.length;
    const slice = posts.slice(offset, offset + limit);
    const hydrated = await hydratePosts(slice);

    return res.json({
      posts: hydrated,
      total,
      hasMore: offset + limit < total,
    });
  } catch (err) {
    console.error('Feed error:', err);
    return res.status(500).json({ error: 'Failed to load feed.' });
  }
});

// GET /api/posts/:id
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const post = await PostRepo.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const [hydrated] = await hydratePosts([post]);
    const comments = await CommentRepo.find({ postId: post.id }, { sortDesc: 'createdAt', limit: 200 });
    const users = await UserRepo.getAll();
    const userMap = new Map(users.map((u) => [u.id, UserRepo.publicProfile(u)]));

    const hydratedComments = comments
      .reverse()
      .map((c) => ({ ...c, author: userMap.get(c.authorId) || null }));

    return res.json({ post: hydrated, comments: hydratedComments });
  } catch (err) {
    console.error('Get post error:', err);
    return res.status(500).json({ error: 'Failed to load post.' });
  }
});

// POST /api/posts
router.post('/', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { caption, hashtags, media, taggedPlace, routeSummary, rideDate, review } = req.body;
    const mod = moderateText(caption, { allowLinks: true, maxLength: 2200 });
    if (!mod.ok) return res.status(400).json({ error: mod.error });
    if (!mod.text) return res.status(400).json({ error: 'Caption is required.' });

    const cleanTags = Array.isArray(hashtags)
      ? hashtags.map((h) => String(h).replace(/^#/, '').toLowerCase().trim()).filter(Boolean)
      : String(caption)
          .match(/#([a-zA-Z0-9_]+)/g)
          ?.map((t) => t.slice(1).toLowerCase()) || [];

    const created = await PostRepo.create({
      authorId: req.userId,
      caption: mod.text,
      hashtags: Array.from(new Set(cleanTags)),
      media: Array.isArray(media) ? media.slice(0, 6) : [],
      taggedPlace: taggedPlace || null,
      routeSummary: routeSummary || null,
      rideDate: rideDate || new Date().toISOString().slice(0, 10),
      review: review?.rating
        ? {
            rating: Math.min(5, Math.max(1, Number(review.rating))),
            pros: Array.isArray(review.pros) ? review.pros.filter(Boolean) : [],
            cons: Array.isArray(review.cons) ? review.cons.filter(Boolean) : [],
            bestTimeToVisit: review.bestTimeToVisit || '',
            roadCondition: review.roadCondition || '',
            parking: review.parking || '',
            safetyTips: review.safetyTips || '',
          }
        : null,
      likes: [],
      savedBy: [],
      sharesCount: 0,
    });

    const [hydrated] = await hydratePosts([created]);
    broadcastEvent('feed:new_post', hydrated);
    return res.status(201).json({ post: hydrated });
  } catch (err) {
    console.error('Create post error:', err);
    return res.status(500).json({ error: 'Failed to publish post.' });
  }
});

// PUT /api/posts/:id
router.put('/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const existing = await PostRepo.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Post not found.' });
    if (existing.authorId !== req.userId) {
      return res.status(403).json({ error: 'You can only edit your own posts.' });
    }

    const { caption, review, taggedPlace } = req.body;
    if (caption !== undefined) {
      const mod = moderateText(caption, { allowLinks: true, maxLength: 2200 });
      if (!mod.ok) return res.status(400).json({ error: mod.error });
    }

    const updated = await PostRepo.updateById(req.params.id, {
      ...(caption !== undefined ? { caption: caption.trim() } : {}),
      ...(review !== undefined ? { review } : {}),
      ...(taggedPlace !== undefined ? { taggedPlace } : {}),
    });

    const [hydrated] = await hydratePosts([updated]);
    return res.json({ post: hydrated });
  } catch (err) {
    console.error('Update post error:', err);
    return res.status(500).json({ error: 'Failed to update post.' });
  }
});

// DELETE /api/posts/:id
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const existing = await PostRepo.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Post not found.' });
    if (existing.authorId !== req.userId) {
      return res.status(403).json({ error: 'You can only delete your own posts.' });
    }

    await PostRepo.deleteById(req.params.id);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to delete post.' });
  }
});

// POST /api/posts/:id/like
router.post('/:id/like', requireAuth, writeLimiter, async (req, res) => {
  try {
    const post = await PostRepo.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const alreadyLiked = (post.likes || []).includes(req.userId);
    const updated = await PostRepo.updateById(post.id, (curr) => {
      const set = new Set(curr.likes || []);
      if (alreadyLiked) set.delete(req.userId);
      else set.add(req.userId);
      return { likes: Array.from(set) };
    });

    if (!alreadyLiked && post.authorId !== req.userId) {
      const actor = await UserRepo.findById(req.userId);
      const notif = await NotificationRepo.create({
        userId: post.authorId,
        actorId: req.userId,
        type: 'like',
        title: `${actor?.name || 'A rider'} liked your post`,
        body: post.caption.slice(0, 80),
        link: `/post/${post.id}`,
        read: false,
      });
      emitToUser(post.authorId, 'notification:new', notif);
    }

    return res.json({ likes: updated.likes });
  } catch {
    return res.status(500).json({ error: 'Failed to toggle like.' });
  }
});

// POST /api/posts/:id/save
router.post('/:id/save', requireAuth, async (req, res) => {
  try {
    const post = await PostRepo.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    const saved = (post.savedBy || []).includes(req.userId);
    const updated = await PostRepo.updateById(post.id, (curr) => {
      const set = new Set(curr.savedBy || []);
      if (saved) set.delete(req.userId);
      else set.add(req.userId);
      return { savedBy: Array.from(set) };
    });
    return res.json({ savedBy: updated.savedBy });
  } catch {
    return res.status(500).json({ error: 'Failed to save post.' });
  }
});

// POST /api/posts/:id/share
router.post('/:id/share', requireAuth, async (req, res) => {
  try {
    const post = await PostRepo.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const updated = await PostRepo.updateById(post.id, (curr) => ({
      sharesCount: (curr.sharesCount || 0) + 1,
    }));

    if (post.authorId !== req.userId) {
      const actor = await UserRepo.findById(req.userId);
      const notif = await NotificationRepo.create({
        userId: post.authorId,
        actorId: req.userId,
        type: 'share',
        title: `${actor?.name || 'A rider'} shared your ride post`,
        body: post.caption.slice(0, 80),
        link: `/post/${post.id}`,
        read: false,
      });
      emitToUser(post.authorId, 'notification:new', notif);
    }

    return res.json({ sharesCount: updated.sharesCount });
  } catch {
    return res.status(500).json({ error: 'Failed to share post.' });
  }
});

// POST /api/posts/:id/comments
router.post('/:id/comments', requireAuth, writeLimiter, async (req, res) => {
  try {
    const post = await PostRepo.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const { text, parentId = null } = req.body;
    const mod = moderateText(text, { maxLength: 1000 });
    if (!mod.ok) return res.status(400).json({ error: mod.error });
    if (!mod.text) return res.status(400).json({ error: 'Comment cannot be empty.' });

    const comment = await CommentRepo.create({
      postId: post.id,
      parentId,
      authorId: req.userId,
      text: mod.text,
      likes: [],
    });

    const actor = await UserRepo.findById(req.userId);
    const hydrated = { ...comment, author: UserRepo.publicProfile(actor) };

    if (post.authorId !== req.userId) {
      const notif = await NotificationRepo.create({
        userId: post.authorId,
        actorId: req.userId,
        type: 'comment',
        title: `${actor?.name || 'A rider'} commented on your post`,
        body: mod.text.slice(0, 90),
        link: `/post/${post.id}`,
        read: false,
      });
      emitToUser(post.authorId, 'notification:new', notif);
    }

    broadcastEvent('post:comment', hydrated);
    return res.status(201).json({ comment: hydrated });
  } catch {
    return res.status(500).json({ error: 'Failed to post comment.' });
  }
});

// POST /api/posts/:id/comments/:commentId/like
router.post('/:id/comments/:commentId/like', requireAuth, writeLimiter, async (req, res) => {
  try {
    const comment = await CommentRepo.findById(req.params.commentId);
    if (!comment || comment.postId !== req.params.id) {
      return res.status(404).json({ error: 'Comment not found.' });
    }
    const alreadyLiked = (comment.likes || []).includes(req.userId);
    const updated = await CommentRepo.updateById(comment.id, (curr) => {
      const set = new Set(curr.likes || []);
      if (alreadyLiked) set.delete(req.userId);
      else set.add(req.userId);
      return { likes: Array.from(set) };
    });
    return res.json({ likes: updated.likes });
  } catch {
    return res.status(500).json({ error: 'Failed to like comment.' });
  }
});

// POST /api/posts/:id/comments/:commentId/report
router.post('/:id/comments/:commentId/report', requireAuth, writeLimiter, async (req, res) => {
  try {
    await ReportRepo.create({
      reporterId: req.userId,
      targetType: 'comment',
      targetId: req.params.commentId,
      reason: String(req.body.reason || 'Spam or inappropriate comment').slice(0, 500),
    });
    return res.status(201).json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to report comment.' });
  }
});

// POST /api/posts/:id/report
router.post('/:id/report', requireAuth, writeLimiter, async (req, res) => {
  try {
    await ReportRepo.create({
      reporterId: req.userId,
      targetType: 'post',
      targetId: req.params.id,
      reason: String(req.body.reason || 'Spam or inappropriate content').slice(0, 500),
    });
    return res.status(201).json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to submit report.' });
  }
});

export default router;

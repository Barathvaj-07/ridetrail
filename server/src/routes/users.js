import express from 'express';
import { NotificationRepo, PostRepo, ReportRepo, UserRepo } from '../db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { emitToUser } from '../realtime.js';
import { moderateText } from '../utils/moderation.js';

const router = express.Router();

// GET /api/users/search?q=...
router.get('/search', optionalAuth, async (req, res) => {
  try {
    const q = String(req.query.q || '');
    const users = await UserRepo.searchUsers(q, 20);
    const me = req.userId ? await UserRepo.findById(req.userId) : null;
    const blocked = new Set(me?.blockedUsers || []);

    const results = users
      .filter((u) => !blocked.has(u.id))
      .map((u) => UserRepo.publicProfile(u));

    return res.json({ users: results });
  } catch (err) {
    console.error('User search error:', err);
    return res.status(500).json({ error: 'Failed to search riders.' });
  }
});

// GET /api/users/profile/:username
router.get('/profile/:username', optionalAuth, async (req, res) => {
  try {
    const param = req.params.username;
    let target =
      param === 'me' && req.userId
        ? await UserRepo.findById(req.userId)
        : await UserRepo.findByUsername(param);

    if (!target) {
      target = await UserRepo.findById(param);
    }
    if (!target) {
      return res.status(404).json({ error: 'Rider profile not found.' });
    }

    const viewerId = req.userId || null;
    const isSelf = viewerId === target.id;
    const isFollower = viewerId && (target.followers || []).includes(viewerId);
    const isBlocked = (target.blockedUsers || []).includes(viewerId);

    if (isBlocked) {
      return res.status(403).json({ error: 'You cannot view this profile.' });
    }

    const canViewContent =
      isSelf ||
      target.privacy === 'public' ||
      (target.privacy === 'followers' && isFollower);

    const allPosts = canViewContent ? await PostRepo.find({ authorId: target.id }, { limit: 60 }) : [];
    const totalKm = (target.savedRoutes || []).reduce((s, r) => s + (Number(r.distanceKm) || 0), 0);

    const pub = UserRepo.publicProfile(target);
    const showVisited = isSelf || (canViewContent && target.showVisitedPlaces !== false);

    return res.json({
      profile: {
        ...pub,
        visitedPlaces: showVisited ? pub.visitedPlaces || [] : [],
        savedRoutes: canViewContent ? pub.savedRoutes || [] : [],
        stats: {
          totalKm: Math.round(totalKm * 10) / 10,
          placesVisitedCount: (target.visitedPlaces || []).length,
          postsCount: allPosts.length,
          followersCount: (target.followers || []).length,
          followingCount: (target.following || []).length,
        },
        isFollowing: Boolean(isFollower),
        isSelf,
        canViewContent,
      },
      posts: allPosts,
      reviews: allPosts.filter((p) => p.review?.rating),
    });
  } catch (err) {
    console.error('Get profile error:', err);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});

// PUT /api/users/profile — edit own profile & privacy controls
router.put('/profile', requireAuth, writeLimiter, async (req, res) => {
  try {
    const {
      name,
      username,
      bio,
      homeCity,
      bikeType,
      avatar,
      coverPhoto,
      privacy,
      showVisitedPlaces,
    } = req.body;

    if (bio) {
      const mod = moderateText(bio, { maxLength: 300 });
      if (!mod.ok) return res.status(400).json({ error: mod.error });
    }
    if (name) {
      const mod = moderateText(name, { maxLength: 60 });
      if (!mod.ok) return res.status(400).json({ error: mod.error });
    }

    let cleanUsername;
    if (username !== undefined) {
      cleanUsername = String(username)
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 24);
      if (cleanUsername.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, _).' });
      }
      const taken = await UserRepo.findByUsername(cleanUsername);
      if (taken && taken.id !== req.userId) {
        return res.status(409).json({ error: 'That @username is already taken.' });
      }
    }

    const updated = await UserRepo.updateById(req.userId, (curr) => ({
      name: name?.trim() || curr.name,
      username: cleanUsername || curr.username,
      bio: bio !== undefined ? String(bio).trim() : curr.bio,
      homeCity: homeCity !== undefined ? String(homeCity).trim() : curr.homeCity,
      bikeType: bikeType?.trim() || curr.bikeType,
      avatar: avatar !== undefined ? avatar : curr.avatar,
      coverPhoto: coverPhoto !== undefined ? coverPhoto : curr.coverPhoto,
      privacy: ['public', 'followers', 'private'].includes(privacy) ? privacy : curr.privacy,
      showVisitedPlaces:
        typeof showVisitedPlaces === 'boolean' ? showVisitedPlaces : curr.showVisitedPlaces,
    }));

    return res.json({ user: UserRepo.sanitize(updated) });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// POST /api/users/:targetId/follow
router.post('/:targetId/follow', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { targetId } = req.params;
    if (targetId === req.userId) {
      return res.status(400).json({ error: 'You cannot follow yourself.' });
    }

    const target = await UserRepo.findById(targetId);
    const me = await UserRepo.findById(req.userId);
    if (!target || !me) return res.status(404).json({ error: 'User not found.' });

    const currentlyFollowing = (me.following || []).includes(targetId);

    await UserRepo.updateById(req.userId, (curr) => {
      const set = new Set(curr.following || []);
      if (currentlyFollowing) set.delete(targetId);
      else set.add(targetId);
      return { following: Array.from(set) };
    });

    const updatedTarget = await UserRepo.updateById(targetId, (curr) => {
      const set = new Set(curr.followers || []);
      if (currentlyFollowing) set.delete(req.userId);
      else set.add(req.userId);
      return { followers: Array.from(set) };
    });

    if (!currentlyFollowing) {
      const notif = await NotificationRepo.create({
        userId: targetId,
        actorId: req.userId,
        type: 'follow',
        title: `${me.name} started following you`,
        body: `@${me.username} rides a ${me.bikeType}`,
        link: `/profile/${me.username}`,
        read: false,
      });
      emitToUser(targetId, 'notification:new', notif);
    }

    return res.json({
      isFollowing: !currentlyFollowing,
      followersCount: (updatedTarget.followers || []).length,
    });
  } catch (err) {
    console.error('Follow error:', err);
    return res.status(500).json({ error: 'Failed to update follow status.' });
  }
});

// POST /api/users/:targetId/block
router.post('/:targetId/block', requireAuth, async (req, res) => {
  try {
    const { targetId } = req.params;
    if (targetId === req.userId) return res.status(400).json({ error: 'Cannot block yourself.' });

    const updated = await UserRepo.updateById(req.userId, (curr) => {
      const set = new Set(curr.blockedUsers || []);
      const wasBlocked = set.has(targetId);
      if (wasBlocked) set.delete(targetId);
      else set.add(targetId);
      return {
        blockedUsers: Array.from(set),
        following: (curr.following || []).filter((id) => id !== targetId),
      };
    });

    return res.json({ blockedUsers: updated.blockedUsers });
  } catch (err) {
    console.error('Block error:', err);
    return res.status(500).json({ error: 'Failed to update block status.' });
  }
});

// POST /api/users/:targetId/report
router.post('/:targetId/report', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { reason } = req.body;
    await ReportRepo.create({
      reporterId: req.userId,
      targetType: 'user',
      targetId: req.params.targetId,
      reason: String(reason || 'Inappropriate behavior').slice(0, 500),
    });
    return res.status(201).json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to submit report.' });
  }
});

// POST /api/users/wishlist
router.post('/wishlist', requireAuth, async (req, res) => {
  try {
    const { placeId, name, category, lat, lng, photo, addedBy } = req.body;
    if (!placeId || !name) return res.status(400).json({ error: 'placeId and name required.' });

    const updated = await UserRepo.updateById(req.userId, (curr) => {
      const list = curr.wishlist || [];
      if (list.some((w) => w.placeId === placeId)) return { wishlist: list };
      return {
        wishlist: [
          {
            placeId,
            name,
            category: category || 'viewpoint',
            lat: lat ?? null,
            lng: lng ?? null,
            photo: photo || '',
            addedBy: addedBy || '',
            addedAt: new Date().toISOString(),
          },
          ...list,
        ],
      };
    });

    return res.json({ wishlist: updated.wishlist });
  } catch {
    return res.status(500).json({ error: 'Failed to save to wishlist.' });
  }
});

// DELETE /api/users/wishlist/:placeId
router.delete('/wishlist/:placeId', requireAuth, async (req, res) => {
  try {
    const updated = await UserRepo.updateById(req.userId, (curr) => ({
      wishlist: (curr.wishlist || []).filter((w) => w.placeId !== req.params.placeId),
    }));
    return res.json({ wishlist: updated.wishlist });
  } catch {
    return res.status(500).json({ error: 'Failed to remove from wishlist.' });
  }
});

export default router;

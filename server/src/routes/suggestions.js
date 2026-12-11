import express from 'express';
import {
  NotificationRepo,
  PostRepo,
  SharedTripRepo,
  SuggestionRepo,
  UserRepo,
} from '../db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { emitToUser } from '../realtime.js';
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

// GET /api/suggestions — incoming and sent "Don't miss this" suggestions
router.get('/', requireAuth, async (req, res) => {
  try {
    const [incomingRaw, sentRaw, users] = await Promise.all([
      SuggestionRepo.find({ toUserId: req.userId }, { limit: 60 }),
      SuggestionRepo.find({ fromUserId: req.userId }, { limit: 60 }),
      UserRepo.getAll(),
    ]);
    const userMap = new Map(users.map((u) => [u.id, UserRepo.publicProfile(u)]));

    const incoming = incomingRaw.map((s) => ({
      ...s,
      fromUser: userMap.get(s.fromUserId) || null,
    }));
    const sent = sentRaw.map((s) => ({
      ...s,
      toUser: userMap.get(s.toUserId) || null,
    }));

    return res.json({ incoming, sent });
  } catch {
    return res.status(500).json({ error: 'Failed to load suggestions.' });
  }
});

// POST /api/suggestions — "Suggest to a rider"
router.post('/', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { toUserId, itemType, itemData, note = '' } = req.body;
    if (!toUserId || !itemType || !itemData) {
      return res.status(400).json({ error: 'toUserId, itemType, and itemData are required.' });
    }

    const target = await UserRepo.findById(toUserId);
    const sender = await UserRepo.findById(req.userId);
    if (!target || !sender) return res.status(404).json({ error: 'Rider not found.' });
    if ((target.blockedUsers || []).includes(req.userId)) {
      return res.status(403).json({ error: 'Cannot send suggestion to this rider.' });
    }

    const mod = moderateText(note, { maxLength: 400 });
    if (!mod.ok) return res.status(400).json({ error: mod.error });

    const created = await SuggestionRepo.create({
      fromUserId: req.userId,
      toUserId,
      itemType,
      itemData,
      note: mod.text,
      status: 'pending',
    });

    const notif = await NotificationRepo.create({
      userId: toUserId,
      actorId: req.userId,
      type: 'suggestion',
      title: `${sender.name} suggested a ${itemType}: "Don't miss this!"`,
      body: itemData.name || itemData.caption || note,
      link: '/suggestions',
      read: false,
    });
    emitToUser(toUserId, 'notification:new', notif);
    emitToUser(toUserId, 'suggestion:new', { ...created, fromUser: UserRepo.publicProfile(sender) });

    return res.status(201).json({ suggestion: created });
  } catch (err) {
    console.error('Create suggestion error:', err);
    return res.status(500).json({ error: 'Failed to send suggestion.' });
  }
});

// POST /api/suggestions/:id/respond — Accept, Save for later, or Dismiss
router.post('/:id/respond', requireAuth, async (req, res) => {
  try {
    const { status, addToWishlist = true } = req.body;
    if (!['accepted', 'saved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid suggestion status.' });
    }

    const existing = await SuggestionRepo.findById(req.params.id);
    if (!existing || existing.toUserId !== req.userId) {
      return res.status(404).json({ error: 'Suggestion not found.' });
    }

    const updated = await SuggestionRepo.updateById(existing.id, { status });

    if ((status === 'accepted' || status === 'saved') && addToWishlist && existing.itemType === 'place') {
      const p = existing.itemData;
      await UserRepo.updateById(req.userId, (curr) => {
        const list = curr.wishlist || [];
        if (list.some((w) => w.placeId === (p.id || p.placeId))) return { wishlist: list };
        return {
          wishlist: [
            {
              placeId: p.id || p.placeId || `sug-${existing.id}`,
              name: p.name,
              category: p.category || 'viewpoint',
              lat: p.lat ?? null,
              lng: p.lng ?? null,
              photo: p.photo || '',
              addedBy: existing.fromUserId,
              addedAt: new Date().toISOString(),
            },
            ...list,
          ],
        };
      });
    }

    return res.json({ suggestion: updated });
  } catch {
    return res.status(500).json({ error: 'Failed to update suggestion.' });
  }
});

// GET /api/suggestions/missed-nearby?lat=&lng=&radiusKm=50
// Places visited or recommended by followed riders near the current route
router.get('/missed-nearby', optionalAuth, async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radiusKm = Math.min(100, Number(req.query.radiusKm) || 55);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.json({ places: [] });
    }

    const me = req.userId ? await UserRepo.findById(req.userId) : null;
    const followingIds = new Set(me?.following || []);
    const myVisited = new Set((me?.visitedPlaces || []).map((v) => v.placeId));
    const users = await UserRepo.getAll();
    const posts = await PostRepo.find({}, { limit: 150 });

    const candidates = new Map();

    // Visited places from followed riders (or public riders if none followed)
    for (const u of users) {
      if (u.id === req.userId) continue;
      const isFollowed = followingIds.has(u.id);
      if (followingIds.size > 0 && !isFollowed) continue;
      if (u.showVisitedPlaces === false || u.privacy === 'private') continue;

      for (const vp of u.visitedPlaces || []) {
        if (!vp.lat || !vp.lng || myVisited.has(vp.placeId)) continue;
        const dist = haversineKm(lat, lng, vp.lat, vp.lng);
        if (dist <= radiusKm) {
          candidates.set(vp.placeId, {
            id: vp.placeId,
            name: vp.name,
            category: vp.category || 'viewpoint',
            lat: vp.lat,
            lng: vp.lng,
            photo: vp.photo || '',
            distanceKm: Math.round(dist * 10) / 10,
            recommendedBy: `@${u.username}`,
            note: vp.notes || 'Visited by a rider you follow',
            rating: vp.rating || 5,
          });
        }
      }
    }

    // Also include tagged places from community posts by followed riders
    for (const p of posts) {
      if (!p.taggedPlace?.lat || !p.taggedPlace?.lng) continue;
      if (followingIds.size > 0 && !followingIds.has(p.authorId)) continue;
      const pid = p.taggedPlace.id || p.taggedPlace.name;
      if (myVisited.has(pid) || candidates.has(pid)) continue;
      const dist = haversineKm(lat, lng, p.taggedPlace.lat, p.taggedPlace.lng);
      if (dist <= radiusKm) {
        const author = users.find((u) => u.id === p.authorId);
        candidates.set(pid, {
          id: pid,
          name: p.taggedPlace.name,
          category: p.taggedPlace.category || 'viewpoint',
          lat: p.taggedPlace.lat,
          lng: p.taggedPlace.lng,
          photo: p.media?.[0]?.url || '',
          distanceKm: Math.round(dist * 10) / 10,
          recommendedBy: author ? `@${author.username}` : 'Community rider',
          note: p.caption.slice(0, 90),
          rating: p.review?.rating || 5,
        });
      }
    }

    const places = Array.from(candidates.values())
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 8);

    return res.json({ places });
  } catch (err) {
    console.error('Missed nearby error:', err);
    return res.status(500).json({ error: 'Failed to load missed nearby spots.' });
  }
});

// Shared Trips (Shared Itinerary & Shared Wishlist co-editing)
router.get('/trips', requireAuth, async (req, res) => {
  try {
    const trips = await SharedTripRepo.find({ collaborators: req.userId }, { sortDesc: 'updatedAt' });
    const users = await UserRepo.getAll();
    const userMap = new Map(users.map((u) => [u.id, UserRepo.publicProfile(u)]));

    const enriched = trips.map((t) => ({
      ...t,
      collaboratorProfiles: (t.collaborators || []).map((id) => userMap.get(id)).filter(Boolean),
    }));
    return res.json({ trips: enriched });
  } catch {
    return res.status(500).json({ error: 'Failed to load shared trips.' });
  }
});

router.post('/trips', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { title, type = 'itinerary', collaboratorIds = [], startLocation = null, stops = [] } = req.body;
    if (!title?.trim()) return res.status(400).json({ error: 'Trip title is required.' });

    const collaborators = Array.from(new Set([req.userId, ...collaboratorIds]));
    const created = await SharedTripRepo.create({
      title: title.trim(),
      type: type === 'wishlist' ? 'wishlist' : 'itinerary',
      ownerId: req.userId,
      collaborators,
      startLocation,
      stops,
    });

    const creator = await UserRepo.findById(req.userId);
    for (const cid of collaborators) {
      if (cid !== req.userId) {
        const notif = await NotificationRepo.create({
          userId: cid,
          actorId: req.userId,
          type: 'trip_edit',
          title: `${creator?.name || 'A rider'} invited you to co-edit "${created.title}"`,
          body: `Shared ${created.type}`,
          link: '/suggestions',
          read: false,
        });
        emitToUser(cid, 'notification:new', notif);
        emitToUser(cid, 'trip:updated', created);
      }
    }

    return res.status(201).json({ trip: created });
  } catch {
    return res.status(500).json({ error: 'Failed to create shared trip.' });
  }
});

router.post('/trips/:tripId/stops', requireAuth, async (req, res) => {
  try {
    const trip = await SharedTripRepo.findById(req.params.tripId);
    if (!trip || !(trip.collaborators || []).includes(req.userId)) {
      return res.status(404).json({ error: 'Shared trip not found.' });
    }
    const { stop } = req.body;
    if (!stop?.name) return res.status(400).json({ error: 'Stop details required.' });

    const me = await UserRepo.findById(req.userId);
    const newStop = {
      id: stop.id || `stop-${Date.now()}`,
      name: stop.name,
      category: stop.category || 'viewpoint',
      lat: stop.lat ?? null,
      lng: stop.lng ?? null,
      addedBy: me?.username || 'rider',
    };

    const updated = await SharedTripRepo.updateById(trip.id, (curr) => {
      const list = curr.stops || [];
      if (list.some((s) => s.id === newStop.id)) return { stops: list };
      return { stops: [...list, newStop] };
    });

    for (const cid of trip.collaborators) {
      emitToUser(cid, 'trip:updated', updated);
    }
    return res.json({ trip: updated });
  } catch {
    return res.status(500).json({ error: 'Failed to add stop to shared trip.' });
  }
});

router.delete('/trips/:tripId/stops/:stopId', requireAuth, async (req, res) => {
  try {
    const trip = await SharedTripRepo.findById(req.params.tripId);
    if (!trip || !(trip.collaborators || []).includes(req.userId)) {
      return res.status(404).json({ error: 'Shared trip not found.' });
    }

    const updated = await SharedTripRepo.updateById(trip.id, (curr) => ({
      stops: (curr.stops || []).filter((s) => s.id !== req.params.stopId),
    }));

    for (const cid of trip.collaborators) {
      emitToUser(cid, 'trip:updated', updated);
    }
    return res.json({ trip: updated });
  } catch {
    return res.status(500).json({ error: 'Failed to remove stop.' });
  }
});

export default router;

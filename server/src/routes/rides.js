import express from 'express';
import { UserRepo } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// GET /api/rides/dashboard — visited places, saved routes, favorites, aggregate stats
router.get('/dashboard', requireAuth, async (req, res) => {
  try {
    const user = await UserRepo.findById(req.userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const visitedPlaces = user.visitedPlaces || [];
    const savedRoutes = user.savedRoutes || [];
    const favorites = user.favorites || [];
    const totalKm = savedRoutes.reduce((acc, r) => acc + (Number(r.distanceKm) || 0), 0);

    return res.json({
      visitedPlaces,
      savedRoutes,
      favorites,
      stats: {
        totalKm: Math.round(totalKm * 10) / 10,
        placesVisitedCount: visitedPlaces.length,
        routesCount: savedRoutes.length,
        favoritesCount: favorites.length,
      },
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    return res.status(500).json({ error: 'Failed to fetch ride history.' });
  }
});

// POST /api/rides/visited — check-in or update a visited place with notes, rating, photo
router.post('/visited', requireAuth, async (req, res) => {
  try {
    const { placeId, name, category, lat, lng, rating, notes, photo } = req.body;
    if (!placeId || !name) {
      return res.status(400).json({ error: 'placeId and name are required.' });
    }

    const updated = await UserRepo.updateById(req.userId, (current) => {
      const list = [...(current.visitedPlaces || [])];
      const existingIdx = list.findIndex((p) => p.placeId === placeId);
      const entry = {
        placeId,
        name,
        category: category || 'viewpoint',
        lat: lat ?? null,
        lng: lng ?? null,
        visitedAt: existingIdx >= 0 ? list[existingIdx].visitedAt : new Date().toISOString(),
        rating: Number(rating) || 5,
        notes: notes || '',
        photo: photo || '',
      };

      if (existingIdx >= 0) {
        list[existingIdx] = { ...list[existingIdx], ...entry };
      } else {
        list.unshift(entry);
      }

      return { visitedPlaces: list };
    });

    return res.json({ visitedPlaces: updated.visitedPlaces });
  } catch (err) {
    console.error('Mark visited error:', err);
    return res.status(500).json({ error: 'Failed to save visited place.' });
  }
});

// DELETE /api/rides/visited/:placeId
router.delete('/visited/:placeId', requireAuth, async (req, res) => {
  try {
    const { placeId } = req.params;
    const updated = await UserRepo.updateById(req.userId, (current) => ({
      visitedPlaces: (current.visitedPlaces || []).filter((p) => p.placeId !== placeId),
    }));
    return res.json({ visitedPlaces: updated.visitedPlaces });
  } catch (err) {
    console.error('Delete visited error:', err);
    return res.status(500).json({ error: 'Failed to remove visited place.' });
  }
});

// POST /api/rides/favorites/toggle
router.post('/favorites/toggle', requireAuth, async (req, res) => {
  try {
    const { placeId } = req.body;
    if (!placeId) return res.status(400).json({ error: 'placeId is required.' });

    const updated = await UserRepo.updateById(req.userId, (current) => {
      const favs = new Set(current.favorites || []);
      if (favs.has(placeId)) {
        favs.delete(placeId);
      } else {
        favs.add(placeId);
      }
      return { favorites: Array.from(favs) };
    });

    return res.json({ favorites: updated.favorites });
  } catch (err) {
    console.error('Toggle favorite error:', err);
    return res.status(500).json({ error: 'Failed to toggle favorite.' });
  }
});

// POST /api/rides/routes — save a planned or completed route
router.post('/routes', requireAuth, async (req, res) => {
  try {
    const { name, routeType, distanceKm, durationMin, startLabel, stops, roadQuality, scenicRating, completed } =
      req.body;
    if (!name) return res.status(400).json({ error: 'Route name is required.' });

    const routeEntry = {
      id: `route-${Date.now()}`,
      name,
      routeType: routeType || 'scenic',
      distanceKm: Number(distanceKm) || 0,
      durationMin: Number(durationMin) || 0,
      date: new Date().toISOString(),
      startLabel: startLabel || 'Current Location',
      stops: Array.isArray(stops) ? stops : [],
      roadQuality: roadQuality || 'Mixed tarmac',
      scenicRating: Number(scenicRating) || 4.5,
      completed: Boolean(completed),
    };

    const updated = await UserRepo.updateById(req.userId, (current) => ({
      savedRoutes: [routeEntry, ...(current.savedRoutes || [])],
    }));

    return res.status(201).json({ savedRoutes: updated.savedRoutes, route: routeEntry });
  } catch (err) {
    console.error('Save route error:', err);
    return res.status(500).json({ error: 'Failed to save route.' });
  }
});

// DELETE /api/rides/routes/:routeId
router.delete('/routes/:routeId', requireAuth, async (req, res) => {
  try {
    const { routeId } = req.params;
    const updated = await UserRepo.updateById(req.userId, (current) => ({
      savedRoutes: (current.savedRoutes || []).filter((r) => r.id !== routeId),
    }));
    return res.json({ savedRoutes: updated.savedRoutes });
  } catch (err) {
    console.error('Delete route error:', err);
    return res.status(500).json({ error: 'Failed to delete route.' });
  }
});

export default router;

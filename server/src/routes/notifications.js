import express from 'express';
import { NotificationRepo, UserRepo } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// GET /api/notifications
router.get('/', requireAuth, async (req, res) => {
  try {
    const list = await NotificationRepo.find({ userId: req.userId }, { limit: 80 });
    const users = await UserRepo.getAll();
    const userMap = new Map(users.map((u) => [u.id, UserRepo.publicProfile(u)]));

    const notifications = list.map((n) => ({
      ...n,
      actor: userMap.get(n.actorId) || null,
    }));
    const unreadCount = list.filter((n) => !n.read).length;
    return res.json({ notifications, unreadCount });
  } catch {
    return res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

// POST /api/notifications/read-all
router.post('/read-all', requireAuth, async (req, res) => {
  try {
    const list = await NotificationRepo.find({ userId: req.userId }, { limit: 150 });
    for (const item of list) {
      if (!item.read) {
        await NotificationRepo.updateById(item.id, { read: true });
      }
    }
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// POST /api/notifications/:id/read
router.post('/:id/read', requireAuth, async (req, res) => {
  try {
    const item = await NotificationRepo.findById(req.params.id);
    if (item && item.userId === req.userId) {
      await NotificationRepo.updateById(item.id, { read: true });
    }
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to update notification.' });
  }
});

export default router;

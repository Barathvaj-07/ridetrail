import express from 'express';
import { ChatRepo, MessageRepo, NotificationRepo, UserRepo } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { emitToChat, emitToUser } from '../realtime.js';
import { moderateText } from '../utils/moderation.js';

const router = express.Router();

// GET /api/chats
router.get('/', requireAuth, async (req, res) => {
  try {
    const chats = await ChatRepo.find({ members: req.userId }, { sortDesc: 'updatedAt', limit: 50 });
    const users = await UserRepo.getAll();
    const userMap = new Map(users.map((u) => [u.id, UserRepo.publicProfile(u)]));

    const allMessages = await MessageRepo.find({}, { limit: 1000 });
    const enriched = chats.map((chat) => {
      const chatMsgs = allMessages.filter((m) => m.chatId === chat.id);
      const unreadCount = chatMsgs.filter(
        (m) => m.senderId !== req.userId && !(m.readBy || []).includes(req.userId)
      ).length;
      return {
        ...chat,
        memberProfiles: (chat.members || []).map((id) => userMap.get(id)).filter(Boolean),
        unreadCount,
      };
    });

    return res.json({ chats: enriched });
  } catch (err) {
    console.error('Get chats error:', err);
    return res.status(500).json({ error: 'Failed to load chats.' });
  }
});

// POST /api/chats — start 1-to-1 DM or group ride crew chat
router.post('/', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { targetUserId, memberIds, name, type = 'dm' } = req.body;
    const me = await UserRepo.findById(req.userId);

    if (type === 'dm') {
      if (!targetUserId) return res.status(400).json({ error: 'targetUserId is required.' });
      if ((me.blockedUsers || []).includes(targetUserId)) {
        return res.status(403).json({ error: 'Unblock this user before messaging.' });
      }
      const target = await UserRepo.findById(targetUserId);
      if (!target) return res.status(404).json({ error: 'Recipient not found.' });
      if ((target.blockedUsers || []).includes(req.userId)) {
        return res.status(403).json({ error: 'Cannot message this user.' });
      }

      const existing = (await ChatRepo.find({ members: req.userId })).find(
        (c) => c.type === 'dm' && c.members.length === 2 && c.members.includes(targetUserId)
      );
      if (existing) {
        return res.json({
          chat: {
            ...existing,
            memberProfiles: [UserRepo.publicProfile(me), UserRepo.publicProfile(target)],
          },
        });
      }

      const created = await ChatRepo.create({
        type: 'dm',
        name: '',
        members: [req.userId, targetUserId],
        lastMessage: null,
      });

      return res.status(201).json({
        chat: {
          ...created,
          memberProfiles: [UserRepo.publicProfile(me), UserRepo.publicProfile(target)],
          unreadCount: 0,
        },
      });
    }

    // Group chat
    const uniqueMembers = Array.from(new Set([req.userId, ...(memberIds || [])]));
    if (uniqueMembers.length < 2) {
      return res.status(400).json({ error: 'Select at least one other rider for the group chat.' });
    }
    const created = await ChatRepo.create({
      type: 'group',
      name: name?.trim() || 'Ride Crew Chat',
      members: uniqueMembers,
      lastMessage: null,
    });
    return res.status(201).json({ chat: created });
  } catch (err) {
    console.error('Create chat error:', err);
    return res.status(500).json({ error: 'Failed to create chat.' });
  }
});

// GET /api/chats/:chatId/messages
router.get('/:chatId/messages', requireAuth, async (req, res) => {
  try {
    const chat = await ChatRepo.findById(req.params.chatId);
    if (!chat || !(chat.members || []).includes(req.userId)) {
      return res.status(404).json({ error: 'Chat not found.' });
    }

    const messages = await MessageRepo.find({ chatId: chat.id }, { sortDesc: 'createdAt', limit: 200 });
    const ordered = messages.reverse();

    // Mark unread messages as read
    for (const msg of ordered) {
      if (msg.senderId !== req.userId && !(msg.readBy || []).includes(req.userId)) {
        await MessageRepo.updateById(msg.id, (curr) => ({
          readBy: Array.from(new Set([...(curr.readBy || []), req.userId])),
        }));
      }
    }

    return res.json({ messages: ordered });
  } catch {
    return res.status(500).json({ error: 'Failed to load messages.' });
  }
});

// POST /api/chats/:chatId/messages
router.post('/:chatId/messages', requireAuth, writeLimiter, async (req, res) => {
  try {
    const chat = await ChatRepo.findById(req.params.chatId);
    if (!chat || !(chat.members || []).includes(req.userId)) {
      return res.status(404).json({ error: 'Chat not found.' });
    }

    const { text = '', type = 'text', payload = null } = req.body;
    if (text) {
      const mod = moderateText(text, { allowLinks: true, maxLength: 2000 });
      if (!mod.ok) return res.status(400).json({ error: mod.error });
    }
    if (!text.trim() && !payload) {
      return res.status(400).json({ error: 'Message text or attachment is required.' });
    }

    const msg = await MessageRepo.create({
      chatId: chat.id,
      senderId: req.userId,
      text: text.trim(),
      type,
      payload,
      readBy: [req.userId],
    });

    const previewText =
      text.trim() ||
      (type === 'image'
        ? '📷 Sent a photo'
        : type === 'location'
        ? '📍 Shared live location'
        : type === 'place'
        ? `📌 Shared place: ${payload?.name || ''}`
        : type === 'route'
        ? `🛣️ Shared route: ${payload?.name || ''}`
        : 'Shared a post');

    await ChatRepo.updateById(chat.id, {
      lastMessage: {
        text: previewText,
        senderId: req.userId,
        createdAt: msg.createdAt,
      },
      updatedAt: msg.createdAt,
    });

    emitToChat(chat.id, 'chat:message', msg);

    const sender = await UserRepo.findById(req.userId);
    for (const memberId of chat.members) {
      if (memberId !== req.userId) {
        emitToUser(memberId, 'chat:message_notify', { chatId: chat.id, message: msg });
        const notif = await NotificationRepo.create({
          userId: memberId,
          actorId: req.userId,
          type: 'message',
          title: `${sender?.name || 'Rider'} sent a message`,
          body: previewText.slice(0, 90),
          link: `/messages?chat=${chat.id}`,
          read: false,
        });
        emitToUser(memberId, 'notification:new', notif);
      }
    }

    return res.status(201).json({ message: msg });
  } catch (err) {
    console.error('Send message error:', err);
    return res.status(500).json({ error: 'Failed to send message.' });
  }
});

export default router;

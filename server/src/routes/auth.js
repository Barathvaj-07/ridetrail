import express from 'express';
import bcrypt from 'bcryptjs';
import { UserRepo } from '../db.js';
import { getEnvConfig } from '../config/env.js';
import {
  requireAuth,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { moderateText } from '../utils/moderation.js';

const router = express.Router();

async function issueSession(user) {
  const token = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  await UserRepo.updateById(user.id, (curr) => ({
    refreshTokens: [...(curr.refreshTokens || []).slice(-4), refreshToken],
  }));
  return {
    token,
    refreshToken,
    user: UserRepo.sanitize(user),
  };
}

// POST /api/auth/register
router.post('/register', authLimiter, async (req, res) => {
  try {
    const { name, username, email, password, bikeType, homeCity } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const nameMod = moderateText(name, { maxLength: 60 });
    if (!nameMod.ok) return res.status(400).json({ error: nameMod.error });

    const existing = await UserRepo.findByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    if (username) {
      const existingHandle = await UserRepo.findByUsername(username);
      if (existingHandle) {
        return res.status(409).json({ error: 'That @username is already taken.' });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await UserRepo.create({
      name: name.trim(),
      username: username?.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
      authProvider: 'local',
      homeCity: homeCity?.trim() || '',
      bikeType: bikeType?.trim() || 'Adventure / Touring Motorcycle',
    });

    return res.status(201).json(await issueSession(created));
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to create account.' });
  }
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await UserRepo.findByEmail(email);
    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    return res.json(await issueSession(user));
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Failed to log in.' });
  }
});

// POST /api/auth/refresh — exchange valid refresh token for new access + refresh tokens
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token is required.' });
    }

    const decoded = verifyRefreshToken(refreshToken);
    const user = await UserRepo.findById(decoded.sub);
    if (!user || !(user.refreshTokens || []).includes(refreshToken)) {
      return res.status(401).json({ error: 'Refresh token revoked or expired.' });
    }

    const nextAccess = signAccessToken(user);
    const nextRefresh = signRefreshToken(user);
    await UserRepo.updateById(user.id, (curr) => ({
      refreshTokens: [...(curr.refreshTokens || []).filter((t) => t !== refreshToken).slice(-4), nextRefresh],
    }));

    return res.json({
      token: nextAccess,
      refreshToken: nextRefresh,
      user: UserRepo.sanitize(user),
    });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired refresh token.' });
  }
});

// POST /api/auth/logout
router.post('/logout', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (refreshToken) {
      try {
        const decoded = verifyRefreshToken(refreshToken);
        await UserRepo.updateById(decoded.sub, (curr) => ({
          refreshTokens: (curr.refreshTokens || []).filter((t) => t !== refreshToken),
        }));
      } catch {
        // Ignore expired token on logout
      }
    }
    return res.json({ ok: true });
  } catch {
    return res.json({ ok: true });
  }
});

// POST /api/auth/google — real Google ID token verification
router.post('/google', authLimiter, async (req, res) => {
  try {
    const { googleClientId } = getEnvConfig();
    if (!googleClientId) {
      return res.status(501).json({
        error:
          'Google Sign-In is not configured. Add GOOGLE_CLIENT_ID to server/.env and VITE_GOOGLE_CLIENT_ID to client/.env.',
        missingKey: 'GOOGLE_CLIENT_ID',
      });
    }

    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({ error: 'Google ID token credential is required.' });
    }

    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyRes.ok) {
      return res.status(401).json({ error: 'Invalid Google credential.' });
    }
    const payload = await verifyRes.json();
    if (payload.aud !== googleClientId) {
      return res.status(401).json({ error: 'Google client ID mismatch.' });
    }

    let user = await UserRepo.findByEmail(payload.email);
    if (!user) {
      user = await UserRepo.create({
        name: payload.name || payload.email.split('@')[0],
        email: payload.email,
        authProvider: 'google',
        avatar: payload.picture || '',
        bikeType: 'Sport Touring Motorcycle',
      });
    }

    return res.json(await issueSession(user));
  } catch (err) {
    console.error('Google login error:', err);
    return res.status(500).json({ error: 'Google authentication failed.' });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await UserRepo.findById(req.userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    return res.json({ user: UserRepo.sanitize(user) });
  } catch (err) {
    console.error('Auth me error:', err);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});

// PUT /api/auth/preferences
router.put('/preferences', requireAuth, async (req, res) => {
  try {
    const { bikeType, preferences, name } = req.body;
    const updated = await UserRepo.updateById(req.userId, (current) => ({
      name: name?.trim() || current.name,
      bikeType: bikeType?.trim() || current.bikeType,
      preferences: {
        ...current.preferences,
        ...(preferences || {}),
      },
    }));

    if (!updated) return res.status(404).json({ error: 'User not found.' });
    return res.json({ user: UserRepo.sanitize(updated) });
  } catch (err) {
    console.error('Update preferences error:', err);
    return res.status(500).json({ error: 'Failed to update settings.' });
  }
});

export default router;

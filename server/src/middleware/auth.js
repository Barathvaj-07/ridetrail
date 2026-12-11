import jwt from 'jsonwebtoken';
import { getEnvConfig } from '../config/env.js';

export function signAccessToken(user) {
  const { jwtSecret } = getEnvConfig();
  const userId = user.id || user._id?.toString();
  return jwt.sign(
    {
      sub: userId,
      email: user.email,
      name: user.name,
      username: user.username,
      type: 'access',
    },
    jwtSecret,
    { expiresIn: '2h' }
  );
}

export function signRefreshToken(user) {
  const { jwtRefreshSecret } = getEnvConfig();
  const userId = user.id || user._id?.toString();
  return jwt.sign(
    {
      sub: userId,
      type: 'refresh',
    },
    jwtRefreshSecret,
    { expiresIn: '30d' }
  );
}

export function verifyRefreshToken(token) {
  const { jwtRefreshSecret } = getEnvConfig();
  const decoded = jwt.verify(token, jwtRefreshSecret);
  if (decoded.type !== 'refresh') throw new Error('Invalid token type');
  return decoded;
}

// Keep backward-compatible alias
export const signToken = signAccessToken;

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    const { jwtSecret } = getEnvConfig();
    const decoded = jwt.verify(token, jwtSecret);
    req.userId = decoded.sub;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid. Please refresh or log in.' });
  }
}

export function optionalAuth(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (token) {
    try {
      const { jwtSecret } = getEnvConfig();
      const decoded = jwt.verify(token, jwtSecret);
      req.userId = decoded.sub;
    } catch {
      req.userId = null;
    }
  }
  next();
}

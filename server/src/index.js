import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDatabase } from './db.js';
import { getEnvConfig, validateStartupEnv } from './config/env.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { initRealtime } from './realtime.js';
import authRoutes from './routes/auth.js';
import ridesRoutes from './routes/rides.js';
import placesRoutes from './routes/places.js';
import routingRoutes from './routes/routing.js';
import weatherRoutes from './routes/weather.js';
import uploadRoutes from './routes/uploads.js';
import usersRoutes from './routes/users.js';
import postsRoutes from './routes/posts.js';
import chatsRoutes from './routes/chats.js';
import notificationsRoutes from './routes/notifications.js';
import suggestionsRoutes from './routes/suggestions.js';
import aiRoutes from './routes/ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../uploads');

const app = express();
const server = http.createServer(app);
const { port, clientOrigin } = getEnvConfig();
const envSummary = validateStartupEnv();

app.use(
  cors({
    origin: clientOrigin ? clientOrigin.split(',') : true,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use('/api', generalLimiter);
app.use('/uploads', express.static(UPLOADS_DIR));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'ridetrail-api', timestamp: new Date().toISOString() });
});

app.get('/api/config/status', (_req, res) => {
  res.json({
    status: envSummary.status,
    warnings: envSummary.warnings,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/rides', ridesRoutes);
app.use('/api/places', placesRoutes);
app.use('/api/routing', routingRoutes);
app.use('/api/weather', weatherRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/posts', postsRoutes);
app.use('/api/chats', chatsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/suggestions', suggestionsRoutes);
app.use('/api/ai', aiRoutes);

async function start() {
  await initDatabase();
  initRealtime(server);
  server.listen(port, () => {
    console.log(`🏍️  RideTrail API + Realtime Socket.IO running on http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

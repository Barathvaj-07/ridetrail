import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { DEMO_USER_SEED } from './data/seedData.js';
import {
  ApiCacheModel,
  ChatModel,
  CommentModel,
  MessageModel,
  NotificationModel,
  PostModel,
  ReportModel,
  SharedTripModel,
  SuggestionModel,
  UserModel,
} from './models/schemas.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_DB_PATH = path.join(__dirname, 'data', 'local-db.json');

let useMongo = false;

export function isMongoActive() {
  return useMongo;
}

function makeUsername(name = 'rider', suffix = '') {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 16) || 'rider';
  return suffix ? `${base}_${suffix}` : base;
}

function defaultCollections() {
  return {
    users: [],
    posts: [],
    comments: [],
    chats: [],
    messages: [],
    notifications: [],
    suggestions: [],
    sharedTrips: [],
    reports: [],
    apiCache: [],
  };
}

function readLocalDb() {
  if (!fs.existsSync(LOCAL_DB_PATH)) {
    fs.mkdirSync(path.dirname(LOCAL_DB_PATH), { recursive: true });
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(defaultCollections(), null, 2), 'utf8');
  }
  const parsed = JSON.parse(fs.readFileSync(LOCAL_DB_PATH, 'utf8'));
  return { ...defaultCollections(), ...parsed };
}

function writeLocalDb(data) {
  fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function normalizeId(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = plain.id || plain._id?.toString();
  delete plain._id;
  delete plain.__v;
  return { id, ...plain };
}

async function ensureStarterCommunity(mode) {
  const existingUsers = mode === 'mongo' ? await UserModel.countDocuments() : readLocalDb().users.length;
  if (existingUsers > 0) {
    // Migrate existing local users missing username/new fields
    if (mode === 'local') {
      const db = readLocalDb();
      let changed = false;
      db.users = db.users.map((u, idx) => {
        const next = { ...u };
        if (!next.username) {
          next.username = makeUsername(u.name || 'rider', idx === 0 ? '' : String(idx));
          changed = true;
        }
        if (!Array.isArray(next.followers)) {
          next.followers = [];
          changed = true;
        }
        if (!Array.isArray(next.following)) {
          next.following = [];
          changed = true;
        }
        if (!Array.isArray(next.blockedUsers)) {
          next.blockedUsers = [];
          changed = true;
        }
        if (!Array.isArray(next.wishlist)) {
          next.wishlist = [];
          changed = true;
        }
        if (!next.privacy) {
          next.privacy = 'public';
          changed = true;
        }
        if (typeof next.showVisitedPlaces !== 'boolean') {
          next.showVisitedPlaces = true;
          changed = true;
        }
        if (next.preferences?.theme === 'system') {
          next.preferences.theme = 'auto';
          changed = true;
        }
        return next;
      });
      if (changed) writeLocalDb(db);
    }
    return;
  }

  const passwordHash = await bcrypt.hash(DEMO_USER_SEED.passwordPlain, 10);
  const rider1 = {
    id: 'user-demo-1',
    name: DEMO_USER_SEED.name,
    username: 'aarav_rides',
    email: DEMO_USER_SEED.email,
    passwordHash,
    authProvider: 'local',
    avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=240&q=80',
    coverPhoto: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=1200&q=80',
    bio: 'Dawn chaser across the Western Ghats. Love twisty ghat tarmac & roadside chai.',
    homeCity: 'Pune, MH',
    bikeType: DEMO_USER_SEED.bikeType,
    privacy: 'public',
    showVisitedPlaces: true,
    preferences: { ...DEMO_USER_SEED.preferences, theme: 'auto' },
    followers: ['user-demo-2'],
    following: ['user-demo-2'],
    blockedUsers: [],
    visitedPlaces: DEMO_USER_SEED.visitedPlaces,
    favorites: DEMO_USER_SEED.favorites,
    wishlist: [],
    savedRoutes: DEMO_USER_SEED.savedRoutes,
    refreshTokens: [],
    createdAt: new Date().toISOString(),
  };

  const rider2 = {
    id: 'user-demo-2',
    name: 'Meera Nair',
    username: 'meera_moto',
    email: 'meera@ridetrail.app',
    passwordHash,
    authProvider: 'local',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=240&q=80',
    coverPhoto: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
    bio: 'Weekend ADV explorer mapping hidden waterfalls and quiet hill spurs.',
    homeCity: 'Lonavala, MH',
    bikeType: 'KTM 390 Adventure',
    privacy: 'public',
    showVisitedPlaces: true,
    preferences: { units: 'km', fuelRangeKm: 340, preferScenic: true, avoidHighways: true, theme: 'auto' },
    followers: ['user-demo-1'],
    following: ['user-demo-1'],
    blockedUsers: [],
    visitedPlaces: [
      {
        placeId: 'spot-pawna-lake',
        name: 'Pawna Lake Backwater Point',
        category: 'lake',
        lat: 18.6708,
        lng: 73.4892,
        visitedAt: new Date(Date.now() - 86400000 * 3).toISOString(),
        rating: 5,
        notes: 'Golden hour by the water is unbeatable.',
        photo: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=80',
      },
    ],
    favorites: ['spot-pawna-lake'],
    wishlist: [],
    savedRoutes: [],
    refreshTokens: [],
    createdAt: new Date().toISOString(),
  };

  const starterPost = {
    id: 'post-starter-1',
    authorId: 'user-demo-2',
    caption: 'Caught the golden hour mist rolling across Pawna backwaters after riding the Bhaja spur. Zero traffic after 4 PM!',
    hashtags: ['sahyadri', 'pawnalake', 'ktm390adv', 'sunsetride'],
    media: [
      {
        url: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=80',
        thumbUrl: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=400&q=70',
        type: 'image',
        hasGps: false,
      },
    ],
    taggedPlace: {
      id: 'spot-pawna-lake',
      name: 'Pawna Lake Backwater Point',
      category: 'lake',
      lat: 18.6708,
      lng: 73.4892,
    },
    routeSummary: { name: 'Lonavala – Pawna Scenic Loop', distanceKm: 42.5, routeType: 'scenic' },
    rideDate: new Date().toISOString().slice(0, 10),
    review: {
      rating: 5,
      pros: ['Smooth lakeside tarmac', 'Open sunset horizon', 'Flat gravel pull-off for side stands'],
      cons: ['Limited street lighting after dusk'],
      bestTimeToVisit: '16:30 – 18:30',
      roadCondition: 'Good tarmac with gentle sweepers',
      parking: 'Free roadside gravel bays',
      safetyTips: 'Ride back before 7 PM or use auxiliary lamps on the ghat descent.',
    },
    likes: ['user-demo-1'],
    savedBy: [],
    sharesCount: 1,
    createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
  };

  const starterChat = {
    id: 'chat-demo-1',
    type: 'dm',
    name: '',
    members: ['user-demo-1', 'user-demo-2'],
    lastMessage: {
      text: 'Are we rolling out at 6:00 AM for Tiger’s Leap?',
      senderId: 'user-demo-2',
      createdAt: new Date(Date.now() - 1800000).toISOString(),
    },
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 1800000).toISOString(),
  };

  const starterMessage = {
    id: 'msg-demo-1',
    chatId: 'chat-demo-1',
    senderId: 'user-demo-2',
    text: 'Are we rolling out at 6:00 AM for Tiger’s Leap?',
    type: 'text',
    payload: null,
    readBy: ['user-demo-2'],
    createdAt: new Date(Date.now() - 1800000).toISOString(),
  };

  const starterSuggestion = {
    id: 'sug-demo-1',
    fromUserId: 'user-demo-2',
    toUserId: 'user-demo-1',
    itemType: 'place',
    itemData: {
      id: 'spot-pawna-lake',
      name: 'Pawna Lake Backwater Point',
      category: 'lake',
      lat: 18.6708,
      lng: 73.4892,
      photo: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=80',
      bestTimeLabel: '16:30 – 18:45 (Golden hour)',
    },
    note: 'Don’t miss the west ridge viewpoint before sunset!',
    status: 'pending',
    createdAt: new Date(Date.now() - 7200000).toISOString(),
  };

  const starterTrip = {
    id: 'trip-demo-1',
    title: 'Sahyadri Weekend Crew Loop',
    type: 'itinerary',
    ownerId: 'user-demo-1',
    collaborators: ['user-demo-1', 'user-demo-2'],
    startLocation: { label: 'Lonavala Rider Hub, MH', lat: 18.7546, lng: 73.4062 },
    stops: [
      {
        id: 'spot-tigers-leap',
        name: "Tiger's Leap (Waghdari)",
        category: 'viewpoint',
        lat: 18.7235,
        lng: 73.3912,
        addedBy: 'aarav_rides',
      },
      {
        id: 'spot-pawna-lake',
        name: 'Pawna Lake Backwater Point',
        category: 'lake',
        lat: 18.6708,
        lng: 73.4892,
        addedBy: 'meera_moto',
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (mode === 'mongo') {
    await UserModel.create([rider1, rider2]);
    await PostModel.create(starterPost);
    await ChatModel.create(starterChat);
    await MessageModel.create(starterMessage);
    await SuggestionModel.create(starterSuggestion);
    await SharedTripModel.create(starterTrip);
  } else {
    const db = readLocalDb();
    db.users.push(rider1, rider2);
    db.posts.push(starterPost);
    db.chats.push(starterChat);
    db.messages.push(starterMessage);
    db.suggestions.push(starterSuggestion);
    db.sharedTrips.push(starterTrip);
    writeLocalDb(db);
  }
}

export async function initDatabase() {
  const uri = process.env.MONGODB_URI?.trim();
  if (uri) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
      useMongo = true;
      console.log('✓ Connected to MongoDB');
      await ensureStarterCommunity('mongo');
      return 'mongodb';
    } catch (err) {
      console.warn('⚠ MongoDB connection failed, falling back to local JSON store:', err.message);
    }
  }

  readLocalDb();
  await ensureStarterCommunity('local');
  console.log('✓ Using built-in persistent JSON store at server/src/data/local-db.json');
  return 'local';
}

/**
 * Generic collection repository helper for dual MongoDB + local JSON operation
 */
function createCollectionRepo(collectionName, MongooseModel) {
  return {
    async find(filter = {}, { sortDesc = 'createdAt', limit = 100 } = {}) {
      if (useMongo) {
        return (await MongooseModel.find(filter).sort({ [sortDesc]: -1 }).limit(limit).lean()).map(
          normalizeId
        );
      }
      const db = readLocalDb();
      let items = db[collectionName] || [];
      items = items.filter((item) =>
        Object.entries(filter).every(([k, v]) => {
          if (v && typeof v === 'object' && v.$in) {
            return Array.isArray(item[k])
              ? item[k].some((val) => v.$in.includes(val))
              : v.$in.includes(item[k]);
          }
          if (Array.isArray(item[k]) && typeof v === 'string') {
            return item[k].includes(v);
          }
          return item[k] === v;
        })
      );
      items.sort((a, b) => String(b[sortDesc] || '').localeCompare(String(a[sortDesc] || '')));
      return items.slice(0, limit);
    },

    async findById(id) {
      if (useMongo) {
        try {
          const doc = await MongooseModel.findById(id).lean();
          return normalizeId(doc);
        } catch {
          return null;
        }
      }
      const db = readLocalDb();
      return (db[collectionName] || []).find((i) => i.id === id) || null;
    },

    async create(data) {
      if (useMongo) {
        const created = await MongooseModel.create(data);
        return normalizeId(created);
      }
      const db = readLocalDb();
      const entry = {
        id: data.id || `${collectionName}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ...data,
        createdAt: data.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db[collectionName].push(entry);
      writeLocalDb(db);
      return entry;
    },

    async updateById(id, updater) {
      if (useMongo) {
        const doc = await MongooseModel.findById(id);
        if (!doc) return null;
        const next = typeof updater === 'function' ? updater(normalizeId(doc)) : updater;
        Object.assign(doc, next);
        await doc.save();
        return normalizeId(doc);
      }
      const db = readLocalDb();
      const list = db[collectionName] || [];
      const idx = list.findIndex((i) => i.id === id);
      if (idx === -1) return null;
      const next = typeof updater === 'function' ? updater(list[idx]) : updater;
      list[idx] = { ...list[idx], ...next, updatedAt: new Date().toISOString() };
      db[collectionName] = list;
      writeLocalDb(db);
      return list[idx];
    },

    async deleteById(id) {
      if (useMongo) {
        await MongooseModel.findByIdAndDelete(id);
        return true;
      }
      const db = readLocalDb();
      db[collectionName] = (db[collectionName] || []).filter((i) => i.id !== id);
      writeLocalDb(db);
      return true;
    },
  };
}

export const UserRepo = {
  async findByEmail(email) {
    const normalized = email.toLowerCase().trim();
    if (useMongo) return normalizeId(await UserModel.findOne({ email: normalized }).lean());
    const db = readLocalDb();
    return db.users.find((u) => u.email === normalized) || null;
  },

  async findByUsername(username) {
    const normalized = username.toLowerCase().trim().replace(/^@/, '');
    if (useMongo) return normalizeId(await UserModel.findOne({ username: normalized }).lean());
    const db = readLocalDb();
    return db.users.find((u) => u.username === normalized) || null;
  },

  async findById(id) {
    if (useMongo) {
      try {
        return normalizeId(await UserModel.findById(id).lean());
      } catch {
        return null;
      }
    }
    const db = readLocalDb();
    return db.users.find((u) => u.id === id) || null;
  },

  async searchUsers(query, limit = 15) {
    const q = query.trim().toLowerCase();
    if (useMongo) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const docs = await UserModel.find({
        $or: [{ name: rx }, { username: rx }, { homeCity: rx }],
      })
        .limit(limit)
        .lean();
      return docs.map(normalizeId);
    }
    const db = readLocalDb();
    return db.users
      .filter(
        (u) =>
          !q ||
          u.name?.toLowerCase().includes(q) ||
          u.username?.toLowerCase().includes(q) ||
          u.homeCity?.toLowerCase().includes(q)
      )
      .slice(0, limit);
  },

  async getAll() {
    if (useMongo) return (await UserModel.find({}).lean()).map(normalizeId);
    return readLocalDb().users;
  },

  async create(userData) {
    const normalizedEmail = userData.email.toLowerCase().trim();
    let username = makeUsername(userData.username || userData.name || 'rider');
    const existingUsername = await this.findByUsername(username);
    if (existingUsername) {
      username = `${username}_${Math.floor(100 + Math.random() * 900)}`;
    }

    const docData = {
      name: userData.name,
      username,
      email: normalizedEmail,
      passwordHash: userData.passwordHash || '',
      authProvider: userData.authProvider || 'local',
      avatar: userData.avatar || '',
      coverPhoto: userData.coverPhoto || '',
      bio: userData.bio || '',
      homeCity: userData.homeCity || '',
      bikeType: userData.bikeType || 'Adventure / Touring Motorcycle',
      privacy: 'public',
      showVisitedPlaces: true,
      preferences: userData.preferences || {
        units: 'km',
        fuelRangeKm: 320,
        preferScenic: true,
        avoidHighways: false,
        theme: 'auto',
      },
      followers: [],
      following: [],
      blockedUsers: [],
      visitedPlaces: userData.visitedPlaces || [],
      favorites: userData.favorites || [],
      wishlist: userData.wishlist || [],
      savedRoutes: userData.savedRoutes || [],
      refreshTokens: [],
    };

    if (useMongo) {
      const created = await UserModel.create(docData);
      return normalizeId(created);
    }
    const db = readLocalDb();
    const newUser = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...docData,
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);
    writeLocalDb(db);
    return newUser;
  },

  async updateById(id, updater) {
    if (useMongo) {
      const user = await UserModel.findById(id);
      if (!user) return null;
      const updatedFields = typeof updater === 'function' ? updater(normalizeId(user)) : updater;
      Object.assign(user, updatedFields);
      await user.save();
      return normalizeId(user);
    }
    const db = readLocalDb();
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    const current = db.users[idx];
    const updatedFields = typeof updater === 'function' ? updater(current) : updater;
    db.users[idx] = { ...current, ...updatedFields };
    writeLocalDb(db);
    return db.users[idx];
  },

  sanitize(user) {
    if (!user) return null;
    const { passwordHash, refreshTokens, _id, __v, ...rest } = user;
    return {
      id: user.id || (_id ? _id.toString() : undefined),
      ...rest,
    };
  },

  publicProfile(user) {
    if (!user) return null;
    const s = this.sanitize(user);
    const { email, blockedUsers, refreshTokens, preferences, ...pub } = s;
    return pub;
  },
};

export const PostRepo = createCollectionRepo('posts', PostModel);
export const CommentRepo = createCollectionRepo('comments', CommentModel);
export const ChatRepo = createCollectionRepo('chats', ChatModel);
export const MessageRepo = createCollectionRepo('messages', MessageModel);
export const NotificationRepo = createCollectionRepo('notifications', NotificationModel);
export const SuggestionRepo = createCollectionRepo('suggestions', SuggestionModel);
export const SharedTripRepo = createCollectionRepo('sharedTrips', SharedTripModel);
export const ReportRepo = createCollectionRepo('reports', ReportModel);

// Fast in-memory cache layer above persistent DB/JSON cache to avoid disk I/O on repeated lookups
const memCache = new Map();

export const CacheRepo = {
  async get(key) {
    const mem = memCache.get(key);
    if (mem) {
      if (mem.expiresAt > Date.now()) return mem.data;
      memCache.delete(key);
    }
    if (useMongo) {
      const entry = await ApiCacheModel.findOne({ key }).lean();
      if (!entry || new Date(entry.expiresAt) < new Date()) return null;
      memCache.set(key, { data: entry.data, expiresAt: new Date(entry.expiresAt).getTime() });
      return entry.data;
    }
    const db = readLocalDb();
    const entry = (db.apiCache || []).find((c) => c.key === key);
    if (!entry || new Date(entry.expiresAt) < new Date()) return null;
    memCache.set(key, { data: entry.data, expiresAt: new Date(entry.expiresAt).getTime() });
    return entry.data;
  },

  async set(key, data, ttlMinutes = 30) {
    const expiresMs = Date.now() + ttlMinutes * 60 * 1000;
    const expiresAt = new Date(expiresMs).toISOString();
    memCache.set(key, { data, expiresAt: expiresMs });
    if (useMongo) {
      await ApiCacheModel.findOneAndUpdate(
        { key },
        { key, data, expiresAt },
        { upsert: true, new: true }
      );
      return;
    }
    const db = readLocalDb();
    const list = (db.apiCache || []).filter((c) => c.key !== key && new Date(c.expiresAt) > new Date());
    list.push({ key, data, expiresAt });
    db.apiCache = list.slice(-120); // cap local cache size
    writeLocalDb(db);
  },
};

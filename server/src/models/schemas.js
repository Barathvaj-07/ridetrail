import mongoose from 'mongoose';

const visitedPlaceSchema = new mongoose.Schema(
  {
    placeId: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, default: 'viewpoint' },
    lat: Number,
    lng: Number,
    visitedAt: { type: String, default: () => new Date().toISOString() },
    rating: { type: Number, min: 1, max: 5, default: 5 },
    notes: { type: String, default: '' },
    photo: { type: String, default: '' },
  },
  { _id: false }
);

const wishlistPlaceSchema = new mongoose.Schema(
  {
    placeId: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, default: 'viewpoint' },
    lat: Number,
    lng: Number,
    photo: { type: String, default: '' },
    addedBy: { type: String, default: '' },
    addedAt: { type: String, default: () => new Date().toISOString() },
  },
  { _id: false }
);

const savedRouteSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    routeType: { type: String, enum: ['shortest', 'scenic', 'long'], default: 'scenic' },
    distanceKm: { type: Number, default: 0 },
    durationMin: { type: Number, default: 0 },
    date: { type: String, default: () => new Date().toISOString() },
    startLabel: { type: String, default: 'Current Location' },
    stops: [String],
    roadQuality: String,
    scenicRating: Number,
    completed: { type: Boolean, default: false },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, default: '' },
    authProvider: { type: String, enum: ['local', 'google'], default: 'local' },
    avatar: { type: String, default: '' },
    coverPhoto: { type: String, default: '' },
    bio: { type: String, default: '', maxlength: 300 },
    homeCity: { type: String, default: '' },
    bikeType: { type: String, default: 'Adventure / Touring Motorcycle' },
    privacy: { type: String, enum: ['public', 'followers', 'private'], default: 'public' },
    showVisitedPlaces: { type: Boolean, default: true },
    preferences: {
      units: { type: String, enum: ['km', 'miles'], default: 'km' },
      fuelRangeKm: { type: Number, default: 320 },
      preferScenic: { type: Boolean, default: true },
      avoidHighways: { type: Boolean, default: false },
      theme: { type: String, enum: ['light', 'dark', 'auto', 'system'], default: 'auto' },
    },
    followers: [{ type: String }],
    following: [{ type: String }],
    blockedUsers: [{ type: String }],
    visitedPlaces: [visitedPlaceSchema],
    favorites: [String],
    wishlist: [wishlistPlaceSchema],
    savedRoutes: [savedRouteSchema],
    refreshTokens: [{ type: String }],
  },
  { timestamps: true }
);

const mediaItemSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    thumbUrl: { type: String, default: '' },
    type: { type: String, enum: ['image', 'video'], default: 'image' },
    hasGps: { type: Boolean, default: false },
    lat: Number,
    lng: Number,
  },
  { _id: false }
);

const postSchema = new mongoose.Schema(
  {
    authorId: { type: String, required: true, index: true },
    caption: { type: String, required: true, maxlength: 2200 },
    hashtags: [{ type: String, lowercase: true, index: true }],
    media: [mediaItemSchema],
    taggedPlace: {
      id: { type: String, index: true },
      name: String,
      category: String,
      lat: Number,
      lng: Number,
    },
    routeSummary: {
      name: String,
      distanceKm: Number,
      routeType: String,
    },
    rideDate: { type: String, default: () => new Date().toISOString().slice(0, 10) },
    review: {
      rating: { type: Number, min: 1, max: 5 },
      pros: [String],
      cons: [String],
      bestTimeToVisit: String,
      roadCondition: String,
      parking: String,
      safetyTips: String,
    },
    likes: [{ type: String }],
    savedBy: [{ type: String }],
    sharesCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);
postSchema.index({ createdAt: -1 });
postSchema.index({ 'taggedPlace.lat': 1, 'taggedPlace.lng': 1 });

const commentSchema = new mongoose.Schema(
  {
    postId: { type: String, required: true, index: true },
    parentId: { type: String, default: null, index: true },
    authorId: { type: String, required: true },
    text: { type: String, required: true, maxlength: 1000 },
    likes: [{ type: String }],
  },
  { timestamps: true }
);

const chatSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['dm', 'group'], default: 'dm' },
    name: { type: String, default: '' },
    members: [{ type: String, index: true }],
    lastMessage: {
      text: String,
      senderId: String,
      createdAt: String,
    },
  },
  { timestamps: true }
);

const messageSchema = new mongoose.Schema(
  {
    chatId: { type: String, required: true, index: true },
    senderId: { type: String, required: true },
    text: { type: String, default: '', maxlength: 2000 },
    type: {
      type: String,
      enum: ['text', 'image', 'post', 'place', 'route', 'location'],
      default: 'text',
    },
    payload: { type: mongoose.Schema.Types.Mixed, default: null },
    readBy: [{ type: String }],
  },
  { timestamps: true }
);
messageSchema.index({ chatId: 1, createdAt: 1 });

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    actorId: { type: String, required: true },
    type: {
      type: String,
      enum: ['like', 'comment', 'follow', 'share', 'message', 'suggestion', 'trip_edit'],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    link: { type: String, default: '' },
    read: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

const suggestionSchema = new mongoose.Schema(
  {
    fromUserId: { type: String, required: true, index: true },
    toUserId: { type: String, required: true, index: true },
    itemType: { type: String, enum: ['place', 'route', 'post'], required: true },
    itemData: { type: mongoose.Schema.Types.Mixed, required: true },
    note: { type: String, default: '', maxlength: 400 },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'saved', 'dismissed'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true }
);

const sharedTripSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    type: { type: String, enum: ['itinerary', 'wishlist'], default: 'itinerary' },
    ownerId: { type: String, required: true },
    collaborators: [{ type: String, index: true }],
    startLocation: { type: mongoose.Schema.Types.Mixed, default: null },
    stops: [{ type: mongoose.Schema.Types.Mixed }],
  },
  { timestamps: true }
);

const reportSchema = new mongoose.Schema(
  {
    reporterId: { type: String, required: true },
    targetType: { type: String, enum: ['post', 'comment', 'user'], required: true },
    targetId: { type: String, required: true },
    reason: { type: String, required: true, maxlength: 500 },
  },
  { timestamps: true }
);

const apiCacheSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, index: true },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

export const UserModel = mongoose.models.User || mongoose.model('User', userSchema);
export const PostModel = mongoose.models.Post || mongoose.model('Post', postSchema);
export const CommentModel = mongoose.models.Comment || mongoose.model('Comment', commentSchema);
export const ChatModel = mongoose.models.Chat || mongoose.model('Chat', chatSchema);
export const MessageModel = mongoose.models.Message || mongoose.model('Message', messageSchema);
export const NotificationModel =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
export const SuggestionModel =
  mongoose.models.Suggestion || mongoose.model('Suggestion', suggestionSchema);
export const SharedTripModel =
  mongoose.models.SharedTrip || mongoose.model('SharedTrip', sharedTripSchema);
export const ReportModel = mongoose.models.Report || mongoose.model('Report', reportSchema);
export const ApiCacheModel =
  mongoose.models.ApiCache || mongoose.model('ApiCache', apiCacheSchema);

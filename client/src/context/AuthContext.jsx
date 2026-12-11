import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  getAuthToken,
  getRefreshToken,
  setAuthSession,
} from '../services/api.js';
import {
  connectSocket,
  disconnectSocket,
  reconnectSocketWithToken,
} from '../services/socketService.js';

const AuthContext = createContext(null);
const LOCAL_PREFS_KEY = 'ridetrail_guest_prefs_v1';

const DEFAULT_PREFS = {
  units: 'km',
  fuelRangeKm: 320,
  preferScenic: true,
  avoidHighways: false,
  bikeType: 'Adventure / Touring Motorcycle',
};

function loadGuestPrefs() {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [guestPrefs, setGuestPrefs] = useState(loadGuestPrefs);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(0);

  const refreshCounts = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const [notifRes, chatRes, sugRes] = await Promise.all([
        apiRequest('/notifications'),
        apiRequest('/chats'),
        apiRequest('/suggestions'),
      ]);
      setUnreadNotifications(notifRes.unreadCount || 0);
      const msgUnread = (chatRes.chats || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      setUnreadMessages(msgUnread);
      const pendingSug = (sugRes.incoming || []).filter((s) => s.status === 'pending').length;
      setPendingSuggestionsCount(pendingSug);
    } catch {
      // Ignore background badge fetch failure
    }
  }, []);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setLoading(false);
      return;
    }

    apiRequest('/auth/me')
      .then((res) => {
        setUser(res.user);
        connectSocket();
        refreshCounts();
      })
      .catch(() => {
        setAuthSession(null, null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [refreshCounts]);

  // Real-time listeners for notifications, incoming chat messages, and suggestions
  useEffect(() => {
    if (!user) return;
    const sock = connectSocket();
    const onNotif = () => setUnreadNotifications((c) => c + 1);
    const onMsg = () => setUnreadMessages((c) => c + 1);
    const onSug = () => setPendingSuggestionsCount((c) => c + 1);

    sock.on('notification:new', onNotif);
    sock.on('chat:message_notify', onMsg);
    sock.on('suggestion:new', onSug);

    return () => {
      sock.off('notification:new', onNotif);
      sock.off('chat:message_notify', onMsg);
      sock.off('suggestion:new', onSug);
    };
  }, [user?.id]);

  const login = async (email, password) => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthSession(res.token, res.refreshToken);
    setUser(res.user);
    reconnectSocketWithToken();
    refreshCounts();
    return res.user;
  };

  const register = async ({ name, username, email, password, bikeType, homeCity }) => {
    const res = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, username, email, password, bikeType, homeCity }),
    });
    setAuthSession(res.token, res.refreshToken);
    setUser(res.user);
    reconnectSocketWithToken();
    refreshCounts();
    return res.user;
  };

  const loginWithGoogle = async (credential) => {
    const res = await apiRequest('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
    setAuthSession(res.token, res.refreshToken);
    setUser(res.user);
    reconnectSocketWithToken();
    refreshCounts();
    return res.user;
  };

  const logout = async () => {
    const rt = getRefreshToken();
    if (rt) {
      apiRequest('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) }).catch(
        () => {}
      );
    }
    setAuthSession(null, null);
    disconnectSocket();
    setUser(null);
    setUnreadNotifications(0);
    setUnreadMessages(0);
    setPendingSuggestionsCount(0);
  };

  const updatePreferences = async (updates) => {
    if (!user) {
      const next = { ...guestPrefs, ...updates };
      setGuestPrefs(next);
      localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(next));
      return next;
    }

    const res = await apiRequest('/auth/preferences', {
      method: 'PUT',
      body: JSON.stringify({
        name: updates.name,
        bikeType: updates.bikeType,
        preferences: {
          units: updates.units ?? user.preferences?.units,
          fuelRangeKm: updates.fuelRangeKm ?? user.preferences?.fuelRangeKm,
          preferScenic: updates.preferScenic ?? user.preferences?.preferScenic,
          avoidHighways: updates.avoidHighways ?? user.preferences?.avoidHighways,
          theme: updates.theme ?? user.preferences?.theme,
        },
      }),
    });
    setUser(res.user);
    return res.user;
  };

  const markPlaceVisited = async (placePayload) => {
    if (!user) throw new Error('AUTH_REQUIRED');
    const res = await apiRequest('/rides/visited', {
      method: 'POST',
      body: JSON.stringify(placePayload),
    });
    setUser((prev) => (prev ? { ...prev, visitedPlaces: res.visitedPlaces } : prev));
    return res.visitedPlaces;
  };

  const removeVisitedPlace = async (placeId) => {
    if (!user) throw new Error('AUTH_REQUIRED');
    const res = await apiRequest(`/rides/visited/${encodeURIComponent(placeId)}`, {
      method: 'DELETE',
    });
    setUser((prev) => (prev ? { ...prev, visitedPlaces: res.visitedPlaces } : prev));
    return res.visitedPlaces;
  };

  const toggleFavorite = async (placeId) => {
    if (!user) throw new Error('AUTH_REQUIRED');
    const res = await apiRequest('/rides/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ placeId }),
    });
    setUser((prev) => (prev ? { ...prev, favorites: res.favorites } : prev));
    return res.favorites;
  };

  const addToWishlist = async (place) => {
    if (!user) throw new Error('AUTH_REQUIRED');
    const res = await apiRequest('/users/wishlist', {
      method: 'POST',
      body: JSON.stringify(place),
    });
    setUser((prev) => (prev ? { ...prev, wishlist: res.wishlist } : prev));
    return res.wishlist;
  };

  const saveRoute = async (routeData) => {
    if (!user) throw new Error('AUTH_REQUIRED');
    const res = await apiRequest('/rides/routes', {
      method: 'POST',
      body: JSON.stringify(routeData),
    });
    setUser((prev) => (prev ? { ...prev, savedRoutes: res.savedRoutes } : prev));
    return res.route;
  };

  const deleteSavedRoute = async (routeId) => {
    if (!user) throw new Error('AUTH_REQUIRED');
    const res = await apiRequest(`/rides/routes/${encodeURIComponent(routeId)}`, {
      method: 'DELETE',
    });
    setUser((prev) => (prev ? { ...prev, savedRoutes: res.savedRoutes } : prev));
  };

  const preferences = user
    ? {
        units: user.preferences?.units || 'km',
        fuelRangeKm: user.preferences?.fuelRangeKm || 320,
        preferScenic: user.preferences?.preferScenic ?? true,
        avoidHighways: user.preferences?.avoidHighways ?? false,
        bikeType: user.bikeType || 'Adventure / Touring Motorcycle',
      }
    : guestPrefs;

  const visitedIds = (user?.visitedPlaces || []).map((v) => v.placeId);
  const favoriteIds = user?.favorites || [];

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        isAuthenticated: Boolean(user),
        loading,
        preferences,
        visitedIds,
        favoriteIds,
        unreadNotifications,
        unreadMessages,
        pendingSuggestionsCount,
        refreshCounts,
        login,
        register,
        loginWithGoogle,
        logout,
        updatePreferences,
        markPlaceVisited,
        removeVisitedPlace,
        toggleFavorite,
        addToWishlist,
        saveRoute,
        deleteSavedRoute,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ImagePlus,
  LocateFixed,
  MapPin,
  MessageCircle,
  Plus,
  Route,
  Send,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useRide } from '../context/RideContext.jsx';
import { apiRequest } from '../services/api.js';
import { uploadMediaFiles } from '../services/mediaService.js';
import { getSocket } from '../services/socketService.js';

export default function MessagesPage() {
  const [searchParams] = useSearchParams();
  const { user, refreshCounts } = useAuth();
  const { startLocation, itinerary, showToast } = useRide();

  const [chats, setChats] = useState([]);
  const [selectedChatId, setSelectedChatId] = useState(searchParams.get('chat') || '');
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [typingUser, setTypingUser] = useState('');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [riderQuery, setRiderQuery] = useState('');
  const [riderResults, setRiderResults] = useState([]);
  const [groupName, setGroupName] = useState('');
  const [groupSelected, setGroupSelected] = useState([]);

  const endRef = useRef(null);
  const typingTimerRef = useRef(null);

  const loadChats = async () => {
    try {
      const res = await apiRequest('/chats');
      const list = res.chats || [];
      setChats(list);
      if (!selectedChatId && list[0]) setSelectedChatId(list[0].id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadChats();
  }, []);

  useEffect(() => {
    if (!selectedChatId) return;
    const sock = getSocket();
    sock.emit('chat:join', selectedChatId);

    apiRequest(`/chats/${selectedChatId}/messages`)
      .then((res) => {
        setMessages(res.messages || []);
        refreshCounts();
        setChats((prev) =>
          prev.map((c) => (c.id === selectedChatId ? { ...c, unreadCount: 0 } : c))
        );
      })
      .catch(() => {});
  }, [selectedChatId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    const sock = getSocket();
    const onMsg = (msg) => {
      if (msg.chatId === selectedChatId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
      setChats((prev) =>
        prev.map((c) =>
          c.id === msg.chatId
            ? {
                ...c,
                lastMessage: { text: msg.text || `Sent ${msg.type}`, createdAt: msg.createdAt },
                unreadCount:
                  msg.chatId === selectedChatId || msg.senderId === user?.id
                    ? 0
                    : (c.unreadCount || 0) + 1,
              }
            : c
        )
      );
    };

    const onTyping = ({ chatId, userId, username }) => {
      if (chatId === selectedChatId && userId !== user?.id) {
        setTypingUser(username || 'Rider');
      }
    };
    const onStopTyping = ({ chatId }) => {
      if (chatId === selectedChatId) setTypingUser('');
    };

    sock.on('chat:message', onMsg);
    sock.on('chat:typing', onTyping);
    sock.on('chat:stop_typing', onStopTyping);
    return () => {
      sock.off('chat:message', onMsg);
      sock.off('chat:typing', onTyping);
      sock.off('chat:stop_typing', onStopTyping);
    };
  }, [selectedChatId, user?.id]);

  useEffect(() => {
    if (!newChatOpen) return;
    apiRequest(`/users/search?q=${encodeURIComponent(riderQuery)}`)
      .then((res) => setRiderResults((res.users || []).filter((u) => u.id !== user?.id)))
      .catch(() => {});
  }, [newChatOpen, riderQuery, user?.id]);

  const handleInputChange = (val) => {
    setText(val);
    if (!selectedChatId) return;
    const sock = getSocket();
    sock.emit('chat:typing', { chatId: selectedChatId, username: user?.username || user?.name });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      sock.emit('chat:stop_typing', { chatId: selectedChatId });
    }, 1500);
  };

  const sendMessagePayload = async ({ msgText = '', type = 'text', payload = null }) => {
    if (!selectedChatId) return;
    try {
      const res = await apiRequest(`/chats/${selectedChatId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text: msgText, type, payload }),
      });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setText('');
      getSocket().emit('chat:stop_typing', { chatId: selectedChatId });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleImageSend = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const [uploaded] = await uploadMediaFiles([file], { includeGps: false });
      await sendMessagePayload({ type: 'image', payload: { url: uploaded.url } });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSharePin = () => {
    if (!navigator.geolocation) {
      sendMessagePayload({
        type: 'location',
        msgText: `Start Hub Pin: ${startLocation.label}`,
        payload: startLocation,
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        sendMessagePayload({
          type: 'location',
          msgText: 'Live GPS Rider Pin',
          payload: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: 'Live GPS Location',
          },
        }),
      () =>
        sendMessagePayload({
          type: 'location',
          msgText: `Rider Hub Pin: ${startLocation.label}`,
          payload: startLocation,
        }),
      { timeout: 5000 }
    );
  };

  const handleShareRoute = () => {
    if (!itinerary?.stops?.length) {
      showToast('Generate a route in the Planner first to share it!', 'info');
      return;
    }
    sendMessagePayload({
      type: 'route',
      msgText: `Shared ${itinerary.stops.length}-stop route (${itinerary.totalDistanceKm} km)`,
      payload: {
        name: `${startLocation.label.split(',')[0]} Trail`,
        distanceKm: itinerary.totalDistanceKm,
        stops: itinerary.stops.map((s) => s.name),
      },
    });
  };

  const handleSharePlace = () => {
    const spot = itinerary?.stops?.[0];
    const target = spot || {
      id: `loc-${startLocation.lat.toFixed(3)}`,
      name: startLocation.label,
      lat: startLocation.lat,
      lng: startLocation.lng,
      category: 'viewpoint',
    };
    sendMessagePayload({
      type: 'place',
      msgText: `Check out this riding spot: ${target.name}`,
      payload: {
        id: target.id,
        name: target.name,
        lat: target.lat,
        lng: target.lng,
        category: target.category || 'viewpoint',
      },
    });
  };

  const startDm = async (targetId) => {
    try {
      const res = await apiRequest('/chats', {
        method: 'POST',
        body: JSON.stringify({ type: 'dm', targetUserId: targetId }),
      });
      setNewChatOpen(false);
      await loadChats();
      setSelectedChatId(res.chat.id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const createGroup = async () => {
    try {
      const res = await apiRequest('/chats', {
        method: 'POST',
        body: JSON.stringify({
          type: 'group',
          name: groupName || 'Ride Crew',
          memberIds: groupSelected,
        }),
      });
      setNewChatOpen(false);
      setGroupName('');
      setGroupSelected([]);
      await loadChats();
      setSelectedChatId(res.chat.id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const activeChat = chats.find((c) => c.id === selectedChatId);
  const getChatTitle = (chat) => {
    if (!chat) return 'Chat';
    if (chat.type === 'group') return chat.name || 'Ride Crew';
    const other = (chat.memberProfiles || []).find((m) => m.id !== user?.id);
    return other ? `${other.name} (@${other.username})` : 'Direct Message';
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6">
      <div className="flex items-center justify-between mb-4">
        <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <MessageCircle className="h-6 w-6 text-orange-500" /> Rider Messages
        </h1>
        <button
          type="button"
          onClick={() => setNewChatOpen(true)}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
        >
          <Plus className="h-4 w-4" /> New Chat / Crew
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-12 h-[calc(100vh-220px)] min-h-[480px]">
        {/* Threads Sidebar */}
        <aside className="lg:col-span-4 rounded-3xl border border-slate-200 bg-white p-3 overflow-y-auto dark:border-slate-800 dark:bg-slate-900 space-y-1.5">
          {chats.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">
              No chats yet. Tap &ldquo;New Chat / Crew&rdquo; to message a rider!
            </p>
          ) : (
            chats.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedChatId(c.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-2xl p-3 text-left transition cursor-pointer ${
                  c.id === selectedChatId
                    ? 'bg-orange-500/15 border border-orange-500/30'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {c.type === 'group' && <Users className="h-3.5 w-3.5 text-orange-500 shrink-0" />}
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {getChatTitle(c)}
                    </p>
                  </div>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {c.lastMessage?.text || 'Start the conversation...'}
                  </p>
                </div>
                {c.unreadCount > 0 && (
                  <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-orange-500 px-1.5 text-[11px] font-bold text-white">
                    {c.unreadCount}
                  </span>
                )}
              </button>
            ))
          )}
        </aside>

        {/* Conversation Pane */}
        <section className="lg:col-span-8 flex flex-col rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {getChatTitle(activeChat)}
            </h2>
            {typingUser && (
              <span className="text-xs font-semibold text-orange-500 animate-pulse">
                {typingUser} is typing...
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m) => {
              const mine = m.senderId === user?.id;
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${
                      mine
                        ? 'bg-orange-500 text-white'
                        : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {m.type === 'image' && m.payload?.url && (
                      <img
                        src={m.payload.url}
                        alt="Shared"
                        className="mb-2 max-h-56 rounded-xl object-cover"
                      />
                    )}
                    {m.type === 'location' && m.payload && (
                      <Link
                        to={`/planner`}
                        className="mb-1 inline-flex items-center gap-1 rounded-lg bg-black/15 px-2.5 py-1 text-xs font-bold"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {m.payload.lat?.toFixed(4)}, {m.payload.lng?.toFixed(4)}
                      </Link>
                    )}
                    {m.type === 'route' && m.payload && (
                      <div className="mb-1 rounded-xl bg-black/15 p-2 text-xs">
                        <strong className="flex items-center gap-1">
                          <Route className="h-3.5 w-3.5" /> {m.payload.name}
                        </strong>
                        <span>{m.payload.stops?.join(' → ')}</span>
                      </div>
                    )}
                    {m.type === 'post' && m.payload && (
                      <Link
                        to={`/post/${m.payload.id}`}
                        className="mb-1.5 block rounded-xl bg-black/15 p-2.5 text-xs hover:bg-black/25"
                      >
                        {m.payload.photo && (
                          <img
                            src={m.payload.photo}
                            alt=""
                            className="mb-1.5 h-24 w-full rounded-lg object-cover"
                          />
                        )}
                        <strong className="block">Post by {m.payload.authorName}</strong>
                        <span className="line-clamp-2 opacity-90">{m.payload.caption}</span>
                      </Link>
                    )}
                    {m.type === 'place' && m.payload && (
                      <Link
                        to={`/place/${encodeURIComponent(m.payload.id || m.payload.name)}?name=${encodeURIComponent(
                          m.payload.name
                        )}&lat=${m.payload.lat || ''}&lng=${m.payload.lng || ''}`}
                        className="mb-1 inline-flex items-center gap-1.5 rounded-xl bg-black/15 px-3 py-1.5 text-xs font-bold hover:bg-black/25"
                      >
                        <MapPin className="h-3.5 w-3.5" /> {m.payload.name}
                      </Link>
                    )}
                    {m.text && <p>{m.text}</p>}
                    <span className="mt-1 block text-[10px] opacity-70 text-right">
                      {new Date(m.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          {/* Input + Attachments */}
          {selectedChatId && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessagePayload({ msgText: text });
              }}
              className="border-t border-slate-200 p-3 dark:border-slate-800 flex items-center gap-2"
            >
              <label
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title="Send image"
              >
                <ImagePlus className="h-4 w-4" />
                <input type="file" accept="image/*" onChange={handleImageSend} className="hidden" />
              </label>
              <button
                type="button"
                onClick={handleSharePin}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title="Send GPS location pin"
              >
                <LocateFixed className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleShareRoute}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title="Share active planned route"
              >
                <Route className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleSharePlace}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                title="Share spot / place"
              >
                <MapPin className="h-4 w-4" />
              </button>

              <input
                type="text"
                value={text}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder="Write a message..."
                className="h-10 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <button
                type="submit"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white hover:bg-orange-600 cursor-pointer"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          )}
        </section>
      </div>

      {/* New Chat / Group Modal */}
      {newChatOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Start DM or Crew Group</h3>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              type="text"
              value={riderQuery}
              onChange={(e) => setRiderQuery(e.target.value)}
              placeholder="Search riders..."
              className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />

            <div className="max-h-48 space-y-2 overflow-y-auto">
              {riderResults.map((r) => {
                const checked = groupSelected.includes(r.id);
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setGroupSelected((prev) =>
                            checked ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                          )
                        }
                        className="h-4 w-4 accent-orange-500"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{r.name}</p>
                        <p className="text-xs text-slate-500">@{r.username}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => startDm(r.id)}
                      className="rounded-lg bg-orange-500/15 px-3 py-1 text-xs font-bold text-orange-600 cursor-pointer"
                    >
                      DM
                    </button>
                  </div>
                );
              })}
            </div>

            {groupSelected.length > 0 && (
              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Crew group name (e.g., Sunday Ghat Crew)"
                  className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={createGroup}
                  className="h-10 w-full rounded-xl bg-orange-500 text-xs font-extrabold text-white cursor-pointer"
                >
                  Create Group ({groupSelected.length + 1} riders)
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

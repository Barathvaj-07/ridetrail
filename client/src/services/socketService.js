import { io } from 'socket.io-client';
import { getAuthToken } from './api.js';

let socket = null;

export function connectSocket() {
  const token = getAuthToken();
  if (socket && socket.connected) {
    return socket;
  }
  if (socket) {
    socket.auth = { token };
    socket.connect();
    return socket;
  }

  const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
  socket = io(socketUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 8,
  });
  return socket;
}

export function reconnectSocketWithToken() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  return connectSocket();
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function getSocket() {
  return socket || connectSocket();
}

import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { getEnvConfig } from './config/env.js';
import { ChatRepo } from './db.js';

let ioInstance = null;

export function initRealtime(httpServer) {
  const { jwtSecret, clientOrigin } = getEnvConfig();
  ioInstance = new Server(httpServer, {
    cors: {
      origin: clientOrigin ? clientOrigin.split(',') : true,
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      socket.userId = null;
      return next();
    }
    try {
      const decoded = jwt.verify(token, jwtSecret);
      socket.userId = decoded.sub;
    } catch {
      socket.userId = null;
    }
    next();
  });

  ioInstance.on('connection', async (socket) => {
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
      try {
        const chats = await ChatRepo.find({ members: socket.userId });
        chats.forEach((c) => socket.join(`chat:${c.id}`));
      } catch {
        // Ignore initial join error
      }
    }

    socket.on('chat:join', (chatId) => {
      if (chatId) socket.join(`chat:${chatId}`);
    });

    socket.on('chat:typing', ({ chatId, username }) => {
      if (chatId && socket.userId) {
        socket.to(`chat:${chatId}`).emit('chat:typing', {
          chatId,
          userId: socket.userId,
          username,
        });
      }
    });

    socket.on('chat:stop_typing', ({ chatId }) => {
      if (chatId && socket.userId) {
        socket.to(`chat:${chatId}`).emit('chat:stop_typing', {
          chatId,
          userId: socket.userId,
        });
      }
    });
  });

  return ioInstance;
}

export function emitToUser(userId, event, payload) {
  if (ioInstance && userId) {
    ioInstance.to(`user:${userId}`).emit(event, payload);
  }
}

export function emitToChat(chatId, event, payload) {
  if (ioInstance && chatId) {
    ioInstance.to(`chat:${chatId}`).emit(event, payload);
  }
}

export function broadcastEvent(event, payload) {
  if (ioInstance) {
    ioInstance.emit(event, payload);
  }
}

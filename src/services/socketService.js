import { io } from 'socket.io-client';

let socket = null;
let currentToken = null;
let connectionStatus = 'offline'; // 'online' | 'reconnecting' | 'offline'
let pendingLocationPayload = null;
const statusListeners = new Set();

function notifyStatus(nextStatus) {
  connectionStatus = nextStatus;
  statusListeners.forEach((listener) => {
    try {
      listener(nextStatus);
    } catch {
      // Ignore listener errors to keep socket lifecycle resilient
    }
  });
}

function getSocketUrl() {
  const url = process.env.EXPO_PUBLIC_SOCKET_URL;
  if (!url) {
    throw new Error('EXPO_PUBLIC_SOCKET_URL is not configured in .env');
  }
  return url.replace(/\/+$/, '');
}

/**
 * Connect (or reuse) the Socket.IO client authenticated with the driver's JWT.
 */
export function connectSocket(token) {
  if (!token) return null;

  if (socket && currentToken === token) {
    if (!socket.connected) {
      notifyStatus('reconnecting');
      socket.connect();
    }
    return socket;
  }

  disconnectSocket();
  currentToken = token;
  notifyStatus('reconnecting');

  socket = io(getSocketUrl(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
    timeout: 10000,
  });

  socket.on('connect', () => {
    notifyStatus('online');
    if (pendingLocationPayload) {
      socket.emit('trip:location:send', pendingLocationPayload);
      pendingLocationPayload = null;
    }
  });

  socket.on('disconnect', () => {
    notifyStatus('reconnecting');
  });

  socket.on('connect_error', () => {
    notifyStatus('reconnecting');
  });

  socket.io.on('reconnect_attempt', () => {
    notifyStatus('reconnecting');
  });

  socket.io.on('reconnect', () => {
    notifyStatus('online');
  });

  return socket;
}

/**
 * Disconnect and clean up the Socket.IO client.
 */
export function disconnectSocket() {
  pendingLocationPayload = null;
  currentToken = null;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  notifyStatus('offline');
}

/**
 * Emit a driver GPS update matching API_CONTRACT.md (`trip:location:send`).
 * Returns true if emitted immediately, false if queued for reconnect.
 */
export function emitTripLocation(payload) {
  if (socket && socket.connected) {
    socket.emit('trip:location:send', payload);
    return true;
  }

  pendingLocationPayload = payload;
  if (socket && !socket.connected) {
    notifyStatus('reconnecting');
  }
  return false;
}

export function getConnectionStatus() {
  return connectionStatus;
}

export function subscribeConnectionStatus(listener) {
  statusListeners.add(listener);
  listener(connectionStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

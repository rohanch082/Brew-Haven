import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;
const SOCKET_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

/** One shared Socket.IO connection per browser tab. Cookies carry staff auth. */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL || undefined, {
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
    });
  }
  return socket;
}

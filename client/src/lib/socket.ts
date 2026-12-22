import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

/** One shared Socket.IO connection per browser tab. Cookies carry staff auth. */
export function getSocket(): Socket {
  if (!socket) {
    socket = io({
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

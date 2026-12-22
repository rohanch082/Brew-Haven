import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { allowedOrigins, env } from '../env.js';
import { getSocketUserFromToken, type AuthUser } from './auth.js';
import { prisma } from './prisma.js';
import { serializeOrder, type FullOrder } from './serializers.js';

let io: Server | null = null;

function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

export function initSocket(server: HttpServer): Server {
  const origins = allowedOrigins();
  io = new Server(server, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || origins.includes(origin)) return callback(null, true);
        return callback(new Error('Origin not allowed'));
      },
      credentials: true,
    },
    serveClient: false,
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const token = cookies[env.cookieName];
      const user = await getSocketUserFromToken(token);
      if (user) socket.data.user = user;
      next();
    } catch {
      next();
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as AuthUser | undefined;
    // Everyone may listen for menu availability changes.
    socket.join('menu');
    // Only authenticated staff/admin sessions enter the staff room.
    if (user) socket.join('staff');

    socket.on('order:subscribe', async (payload: { token?: unknown } | undefined, ack?: (result: unknown) => void) => {
      const token = typeof payload?.token === 'string' ? payload.token : '';
      if (!/^[a-f0-9]{24,96}$/i.test(token)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'INVALID_TOKEN' });
        return;
      }
      const order = await prisma.order.findUnique({ where: { publicToken: token }, select: { id: true } });
      if (!order) {
        if (typeof ack === 'function') ack({ ok: false, error: 'ORDER_NOT_FOUND' });
        return;
      }
      await socket.join(`order:${token}`);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('order:unsubscribe', async (payload: { token?: unknown } | undefined) => {
      const token = typeof payload?.token === 'string' ? payload.token : '';
      if (/^[a-f0-9]{24,96}$/i.test(token)) await socket.leave(`order:${token}`);
    });
  });

  return io;
}

export function emitOrderNew(order: FullOrder) {
  if (!io) return;
  io.to('staff').emit('order:new', serializeOrder(order, 'staff'));
}

/** Staff get the operational payload; the customer room gets only public fields. */
export function emitOrderUpdate(order: FullOrder) {
  if (!io) return;
  io.to('staff').emit('order:updated', serializeOrder(order, 'staff'));
  io.to(`order:${order.publicToken}`).emit('order:updated', serializeOrder(order, 'public'));
}

export function emitMenuAvailability(payload: { menuItemId: number; isAvailable: boolean; categoryId: number; name: string }) {
  if (!io) return;
  io.to('menu').emit('menu:updated', payload);
  io.to('staff').emit('menu:updated', payload);
}

/** Tells menu screens to refetch after an admin changes items or categories. */
export function emitMenuRefresh(reason: string) {
  if (!io) return;
  io.to('menu').emit('menu:updated', { reason });
  io.to('staff').emit('menu:updated', { reason });
}

/** Immediately revokes realtime access for a deactivated or reset account. */
export function disconnectUser(userId: number) {
  if (!io) return;
  for (const socket of io.sockets.sockets.values()) {
    const user = socket.data.user as AuthUser | undefined;
    if (user?.id === userId) {
      socket.leave('staff');
      socket.disconnect(true);
    }
  }
}

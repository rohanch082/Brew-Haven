import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { allowedOrigins, env } from './env.js';
import { AppError, errorHandler, notFoundHandler } from './lib/http.js';
import { prisma } from './lib/prisma.js';
import adminRouter from './routes/admin.js';
import authRouter from './routes/auth.js';
import publicRouter from './routes/public.js';
import staffRouter from './routes/staff.js';
import webhookRouter from './routes/webhooks.js';

function isAllowedOrigin(origin: string, req: Request): boolean {
  if (allowedOrigins().includes(origin)) return true;
  const sameOrigin = `${req.protocol}://${req.get('host')}`;
  return origin === sameOrigin;
}

/** Blocks cross-site state-changing requests. SameSite cookies are the first line; this is defence in depth. */
function originGuard(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin || isAllowedOrigin(origin, req)) return next();
  return next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'This request came from an untrusted origin.'));
}

function findClientDist(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../client/dist'),
    path.resolve(process.cwd(), '../client/dist'),
    path.resolve(process.cwd(), 'client/dist'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) return candidate;
  }
  return null;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.isProd) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins().includes(origin)) return callback(null, true);
        return callback(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Origin not allowed.'));
      },
      credentials: true,
    }),
  );
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buffer) => {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
      },
    }),
  );
  app.use(cookieParser());

  const uploadDir = path.resolve(process.cwd(), 'uploads');
  app.use('/uploads', express.static(uploadDir, { index: false, maxAge: env.isProd ? '7d' : 0 }));

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, database: 'up', time: new Date().toISOString() });
    } catch {
      res.status(503).json({ ok: false, database: 'down' });
    }
  });

  // Razorpay webhooks are authenticated by their own HMAC signature.
  app.use('/api/webhooks', webhookRouter);

  app.use(
    '/api',
    originGuard,
    rateLimit({
      windowMs: 10 * 60 * 1000,
      limit: 1200,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: 'Too many requests. Please try again shortly.', code: 'RATE_LIMITED' },
    }),
  );

  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/admin', adminRouter);

  app.use('/api', notFoundHandler);

  // In production, or after a local build, Express serves the React app on one origin.
  const clientDist = findClientDist();
  if (clientDist) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/uploads/') || req.path.startsWith('/api/')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

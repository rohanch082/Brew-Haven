import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError, asyncHandler } from '../lib/http.js';
import { authenticateRequest, type RoleName } from '../lib/auth.js';

export const requireAuth: RequestHandler = asyncHandler(async (req, _res, next) => {
  const user = await authenticateRequest(req);
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  req.user = user;
  next();
});

export function requireRole(...roles: RoleName[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do that.'));
    }
    return next();
  };
}

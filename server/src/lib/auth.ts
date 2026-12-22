import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { env } from '../env.js';
import { prisma } from './prisma.js';

export type RoleName = 'ADMIN' | 'STAFF';
export type StaffRole = RoleName;

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: RoleName;
}

interface SessionPayload {
  sub: string;
  role: RoleName;
  tv: number;
}

export const BCRYPT_ROUNDS = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signSession(user: AuthUser, tokenVersion: number): string {
  return jwt.sign({ sub: String(user.id), role: user.role, tv: tokenVersion }, env.jwtSecret, {
    expiresIn: `${env.sessionTtlHours}h`,
  });
}

function verifyToken(token: string): SessionPayload | null {
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as jwt.JwtPayload;
    if (!decoded || typeof decoded !== 'object' || typeof decoded.sub !== 'string') return null;
    if (typeof decoded.tv !== 'number') return null;
    return { sub: decoded.sub, role: decoded.role as RoleName, tv: decoded.tv };
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(env.cookieName, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/',
    maxAge: env.sessionTtlHours * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(env.cookieName, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/',
  });
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (key === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

/** Resolve a session cookie into a live, active user from the database. */
export async function authenticateRequest(req: Request): Promise<AuthUser | null> {
  const token = readCookie(req, env.cookieName);
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  const id = Number(payload.sub);
  if (!Number.isInteger(id) || id <= 0) return null;

  const user = await prisma.user.findUnique({
    where: { id },
    include: { role: { select: { name: true } } },
  });
  if (!user || !user.isActive || user.tokenVersion !== payload.tv) return null;
  if (user.role.name !== 'ADMIN' && user.role.name !== 'STAFF') return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role.name };
}

export function getSocketUserFromToken(token: string | null | undefined): Promise<AuthUser | null> {
  return (async () => {
    if (!token) return null;
    const payload = verifyToken(token);
    if (!payload) return null;
    const id = Number(payload.sub);
    if (!Number.isInteger(id) || id <= 0) return null;
    const user = await prisma.user.findUnique({
      where: { id },
      include: { role: { select: { name: true } } },
    });
    if (!user || !user.isActive || user.tokenVersion !== payload.tv) return null;
    if (user.role.name !== 'ADMIN' && user.role.name !== 'STAFF') return null;
    return { id: user.id, name: user.name, email: user.email, role: user.role.name as RoleName };
  })();
}

export function passwordIsStrong(password: string): boolean {
  return password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password);
}

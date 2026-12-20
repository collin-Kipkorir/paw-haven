import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { JWT_SECRET, SESSION_TTL_SECONDS } from './env.js';
import { get, run } from './db.js';
import { AppError, nowIso } from './utils.js';

export type Role = 'customer' | 'employee' | 'manager' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  emailVerified: boolean;
}

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  phone: string | null;
  role: Role;
  active: number;
  email_verified: number;
  token_version: number;
  notification_prefs: string;
  loyalty_points: number;
  created_at: string;
  updated_at: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = Buffer.from(parts[4], 'hex');
    const expected = Buffer.from(parts[5], 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length, { N, r, p });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signToken(user: { id: number; role: Role; token_version: number }): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      tv: user.token_version,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    }),
  );
  const data = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

interface TokenPayload {
  sub: number;
  role: Role;
  tv: number;
  exp: number;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, sig] = parts;
    const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest();
    const actual = Buffer.from(sig, 'base64url');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as TokenPayload;
    if (!json.exp || json.exp < Math.floor(Date.now() / 1000)) return null;
    if (typeof json.sub !== 'number') return null;
    return json;
  } catch {
    return null;
  }
}

function loadUserFromToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  const user = get<UserRow>('SELECT * FROM users WHERE id = ?', payload.sub);
  if (!user || !user.active) return null;
  if (user.token_version !== payload.tv) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role, emailVerified: !!user.email_verified };
}

function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  return undefined;
}

/** Attaches req.user when a valid token is present. Never rejects. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const user = loadUserFromToken(extractToken(req));
  if (user) req.user = user;
  next();
}

/** Requires a valid session. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = loadUserFromToken(extractToken(req));
  if (!user) {
    res.status(401).json({ error: { message: 'You must be signed in.', code: 'UNAUTHENTICATED' } });
    return;
  }
  req.user = user;
  next();
}

export function hasRole(user: AuthUser | undefined, roles: Role[]): boolean {
  return !!user && roles.includes(user.role);
}

/** Requires one of the given roles. Use after requireAuth or alone (loads token itself). */
export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user || loadUserFromToken(extractToken(req));
    if (!user) {
      res.status(401).json({ error: { message: 'You must be signed in.', code: 'UNAUTHENTICATED' } });
      return;
    }
    if (!roles.includes(user.role)) {
      res.status(403).json({ error: { message: 'You do not have permission to do this.', code: 'FORBIDDEN' } });
      return;
    }
    req.user = user;
    next();
  };
}

export const requireStaff = requireRole('employee', 'manager', 'admin');
export const requireManager = requireRole('manager', 'admin');
export const requireAdmin = requireRole('admin');

export function getUserById(id: number): UserRow | undefined {
  return get<UserRow>('SELECT * FROM users WHERE id = ?', id);
}

export function publicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    role: user.role,
    active: !!user.active,
    emailVerified: !!user.email_verified,
    notificationPrefs: JSON.parse(user.notification_prefs || '{}') as Record<string, boolean>,
    loyaltyPoints: user.loyalty_points,
    createdAt: user.created_at,
  };
}

export function assertOwnership(ownerId: number | null | undefined, req: Request): void {
  if (!req.user) throw new AppError(401, 'You must be signed in.', 'UNAUTHENTICATED');
  if (req.user.role === 'customer' && ownerId !== req.user.id) {
    throw new AppError(403, 'You do not have permission to access this resource.', 'FORBIDDEN');
  }
}

export function createAudit(userId: number | null | undefined, action: string, entity?: string, entityId?: string | number, meta?: unknown): void {
  try {
    run(
      'INSERT INTO audit_logs (user_id, action, entity, entity_id, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      userId ?? null,
      action,
      entity ?? null,
      entityId !== undefined ? String(entityId) : null,
      meta !== undefined ? JSON.stringify(meta) : null,
      nowIso(),
    );
  } catch {
    /* audit logging must never break the request */
  }
}

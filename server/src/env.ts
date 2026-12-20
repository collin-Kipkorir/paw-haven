import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// In dev: server/src -> server root. In build: server/dist -> server root.
export const SERVER_ROOT = path.resolve(here, '..');

export const NODE_ENV = process.env.NODE_ENV || 'development';
export const IS_PRODUCTION = NODE_ENV === 'production';
export const PORT = Number(process.env.PORT || 3001);

export const DATA_DIR =
  process.env.DATA_DIR ||
  (process.env.VERCEL ? '/tmp/pawhaven' : path.join(SERVER_ROOT, 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });

export const DATABASE_PATH = process.env.DATABASE_PATH || path.join(DATA_DIR, 'pawhaven.db');

function resolveJwtSecret(): string {
  const fromEnv = process.env.JWT_SECRET;
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  if (IS_PRODUCTION) {
    throw new Error('JWT_SECRET must be set to a value of at least 32 characters in production.');
  }
  const secretFile = path.join(DATA_DIR, '.jwt-secret');
  if (!fs.existsSync(secretFile)) {
    fs.writeFileSync(secretFile, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  }
  return fs.readFileSync(secretFile, 'utf8').trim();
}

export const JWT_SECRET = resolveJwtSecret();
export const SESSION_TTL_SECONDS = Number(process.env.SESSION_TTL_SECONDS || 60 * 60 * 24 * 7);

export const APP_URL = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');

export const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
export const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
export const STRIPE_TAX_ENABLED = process.env.STRIPE_TAX_ENABLED === 'true';
export const STRIPE_CONFIGURED = STRIPE_SECRET_KEY.length > 0;

export const SMTP_HOST = process.env.SMTP_HOST || '';
export const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
export const SMTP_SECURE = process.env.SMTP_SECURE === 'true';
export const SMTP_USER = process.env.SMTP_USER || '';
export const SMTP_PASS = process.env.SMTP_PASS || '';
export const EMAIL_FROM = process.env.EMAIL_FROM || 'Paw Haven Pet Store <no-reply@pawhaven.example>';
export const EMAIL_CONFIGURED = SMTP_HOST.length > 0;

export const CLIENT_DIST = path.resolve(SERVER_ROOT, '..', 'client', 'dist');

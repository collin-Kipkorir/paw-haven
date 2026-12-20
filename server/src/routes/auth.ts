import { Router, type Request } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db.js';
import { APP_URL, NODE_ENV } from '../env.js';
import { createAudit, hashPassword, publicUser, requireAuth, signToken, verifyPassword, type UserRow } from '../auth.js';
import { AppError, clientIp, nowIso, randomToken, rateLimit, route, sha256, validate } from '../utils.js';
import { buildEmail, sendEmail } from '../services/email.js';

export const authRouter = Router();

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password is too long.')
  .regex(/[A-Za-z]/, 'Password must include a letter.')
  .regex(/[0-9]/, 'Password must include a number.');

const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(120),
  email: z.string().trim().email('Enter a valid email address.').max(254),
  password: passwordSchema,
});

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 12, key: (req) => `${clientIp(req)}:${String((req.body as { email?: string })?.email || '').toLowerCase()}`, message: 'Too many sign-in attempts. Please wait 15 minutes and try again.' });
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, key: (req) => clientIp(req), message: 'Too many registration attempts. Please try again later.' });
const recoveryLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, key: (req) => clientIp(req), message: 'Too many password reset requests. Please try again later.' });

function issueToken(user: UserRow): string {
  return signToken({ id: user.id, role: user.role, token_version: user.token_version });
}

async function sendTokenEmail(user: UserRow, type: 'verify_email' | 'reset_password'): Promise<void> {
  const rawToken = randomToken(32);
  const expires = new Date(Date.now() + (type === 'verify_email' ? 24 : 1) * 60 * 60 * 1000).toISOString();
  run('INSERT INTO email_tokens (user_id, token_hash, type, expires_at, created_at) VALUES (?, ?, ?, ?, ?)', user.id, sha256(rawToken), type, expires, nowIso());
  const link = type === 'verify_email' ? `${APP_URL}/verify-email?token=${rawToken}` : `${APP_URL}/reset-password?token=${rawToken}`;
  const title = type === 'verify_email' ? 'Verify your email address' : 'Reset your Paw Haven password';
  const intro =
    type === 'verify_email'
      ? 'Confirm your email address to finish setting up your Paw Haven account.'
      : 'We received a request to reset your password. This link is valid for 1 hour. If you did not request it, ignore this email.';
  const content = buildEmail(title, [`Hello ${user.name},`, intro], { label: type === 'verify_email' ? 'Verify email' : 'Choose a new password', url: link });
  const result = await sendEmail({ to: user.email, subject: title, body: content.body, html: content.html, template: type });
  if (NODE_ENV !== 'production' && result.status === 'queued') {
    // Development aid only when SMTP is not configured. Never returned by the API.
    console.log(`[dev-email-link] ${type} for ${user.email}: ${link}`);
  }
}

authRouter.post(
  '/register',
  registerLimiter,
  route(async (req, res) => {
    const data = validate(registerSchema, req.body);
    const email = data.email.toLowerCase();
    const existing = get<UserRow>('SELECT * FROM users WHERE email = ? COLLATE NOCASE', email);
    if (existing) throw new AppError(409, 'An account with this email already exists. Sign in instead.', 'EMAIL_TAKEN');
    const now = nowIso();
    const ins = run(
      `INSERT INTO users (email, password_hash, name, role, email_verified, notification_prefs, created_at, updated_at) VALUES (?, ?, ?, 'customer', 0, ?, ?, ?)`,
      email,
      hashPassword(data.password),
      data.name,
      JSON.stringify({ orderUpdates: true, promotions: false, support: true }),
      now,
      now,
    );
    const user = get<UserRow>('SELECT * FROM users WHERE id = ?', ins.lastInsertRowid)!;
    await sendTokenEmail(user, 'verify_email');
    createAudit(user.id, 'auth.register', 'user', user.id);
    res.status(201).json({ token: issueToken(user), user: publicUser(user) });
  }),
);

authRouter.post(
  '/login',
  loginLimiter,
  route(async (req, res) => {
    const data = validate(z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(128) }), req.body);
    const user = get<UserRow>('SELECT * FROM users WHERE email = ? COLLATE NOCASE', data.email.toLowerCase());
    if (!user || !verifyPassword(data.password, user.password_hash)) {
      throw new AppError(401, 'Incorrect email or password.', 'INVALID_CREDENTIALS');
    }
    if (!user.active) throw new AppError(403, 'This account is not active. Contact the store administrator.', 'ACCOUNT_DISABLED');
    res.json({ token: issueToken(user), user: publicUser(user) });
  }),
);

authRouter.post(
  '/logout',
  requireAuth,
  route(async (req, res) => {
    run('UPDATE users SET token_version = token_version + 1, updated_at = ? WHERE id = ?', nowIso(), req.user!.id);
    res.json({ ok: true });
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  route(async (req, res) => {
    const user = get<UserRow>('SELECT * FROM users WHERE id = ?', req.user!.id)!;
    res.json({ user: publicUser(user) });
  }),
);

authRouter.patch(
  '/me',
  requireAuth,
  route(async (req, res) => {
    const data = validate(
      z.object({
        name: z.string().trim().min(1).max(120).optional(),
        phone: z.string().trim().max(30).regex(/^[0-9+()\-.\s]*$/, 'Phone number has invalid characters.').optional(),
        notificationPrefs: z
          .object({ orderUpdates: z.boolean().optional(), promotions: z.boolean().optional(), support: z.boolean().optional() })
          .optional(),
      }),
      req.body,
    );
    const user = get<UserRow>('SELECT * FROM users WHERE id = ?', req.user!.id)!;
    const prefs = { ...JSON.parse(user.notification_prefs || '{}'), ...(data.notificationPrefs || {}) };
    run(
      'UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone), notification_prefs = ?, updated_at = ? WHERE id = ?',
      data.name ?? null,
      data.phone ?? null,
      JSON.stringify(prefs),
      nowIso(),
      user.id,
    );
    res.json({ user: publicUser(get<UserRow>('SELECT * FROM users WHERE id = ?', user.id)!) });
  }),
);

authRouter.post(
  '/forgot-password',
  recoveryLimiter,
  route(async (req, res) => {
    const data = validate(z.object({ email: z.string().trim().email().max(254) }), req.body);
    const user = get<UserRow>('SELECT * FROM users WHERE email = ? COLLATE NOCASE', data.email.toLowerCase());
    if (user && user.active) await sendTokenEmail(user, 'reset_password');
    // Always the same response so the endpoint cannot be used to find registered emails.
    res.json({ ok: true, message: 'If an account exists for that email, a password reset link has been sent.' });
  }),
);

authRouter.post(
  '/reset-password',
  recoveryLimiter,
  route(async (req, res) => {
    const data = validate(z.object({ token: z.string().min(10).max(200), password: passwordSchema }), req.body);
    const row = get<{ id: number; user_id: number; expires_at: string; used_at: string | null }>('SELECT * FROM email_tokens WHERE token_hash = ? AND type = ?', sha256(data.token), 'reset_password');
    if (!row || row.used_at || row.expires_at < nowIso()) {
      throw new AppError(400, 'This password reset link is invalid or has expired. Request a new one.', 'INVALID_TOKEN');
    }
    const now = nowIso();
    run('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?', hashPassword(data.password), now, row.user_id);
    run('UPDATE email_tokens SET used_at = ? WHERE id = ?', now, row.id);
    run(`UPDATE email_tokens SET used_at = ? WHERE user_id = ? AND type = 'reset_password' AND used_at IS NULL`, now, row.user_id);
    createAudit(row.user_id, 'auth.password_reset', 'user', row.user_id);
    res.json({ ok: true, message: 'Your password was updated. Sign in with your new password.' });
  }),
);

authRouter.post(
  '/verify-email',
  route(async (req, res) => {
    const data = validate(z.object({ token: z.string().min(10).max(200) }), req.body);
    const row = get<{ id: number; user_id: number; expires_at: string; used_at: string | null }>('SELECT * FROM email_tokens WHERE token_hash = ? AND type = ?', sha256(data.token), 'verify_email');
    if (!row || row.used_at || row.expires_at < nowIso()) throw new AppError(400, 'This verification link is invalid or has expired.', 'INVALID_TOKEN');
    const now = nowIso();
    run('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?', now, row.user_id);
    run('UPDATE email_tokens SET used_at = ? WHERE id = ?', now, row.id);
    res.json({ ok: true, message: 'Your email address is verified.' });
  }),
);

authRouter.post(
  '/resend-verification',
  requireAuth,
  route(async (req, res) => {
    const user = get<UserRow>('SELECT * FROM users WHERE id = ?', req.user!.id)!;
    if (user.email_verified) {
      res.json({ ok: true, message: 'Your email address is already verified.' });
      return;
    }
    await sendTokenEmail(user, 'verify_email');
    res.json({ ok: true, message: 'A new verification email has been queued.' });
  }),
);

export function listEmailTokensForUser(userId: number) {
  return all<{ id: number; type: string; expires_at: string; used_at: string | null }>('SELECT * FROM email_tokens WHERE user_id = ? ORDER BY id DESC', userId);
}

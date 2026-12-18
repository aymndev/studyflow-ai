import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import nodemailer from 'nodemailer';
import { db } from '../db.js';
import { config } from '../config.js';
import { ah, validate, createSession, publicUser, requireAuth, HttpError, sha256, COOKIE, audit } from '../http.js';
import { usageSummary } from '../services/plans.js';

const r = Router();
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer', 12);

// Simple in-memory rate limit for credential endpoints (per IP + route).
const hits = new Map();
function rateLimit(max, windowMs) {
  return (req, _res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    arr.push(now);
    hits.set(key, arr);
    if (arr.length > max) return next(new HttpError(429, 'Too many attempts. Please wait a few minutes.', 'rate_limited'));
    next();
  };
}

const Password = z.string().min(8, 'must be at least 8 characters').max(200);
const Email = z.string().trim().toLowerCase().email('must be a valid email');

r.post('/register', rateLimit(10, 15 * 60000), ah(async (req, res) => {
  const body = validate(z.object({ name: z.string().trim().min(1).max(100), email: Email, password: Password, locale: z.enum(['fr', 'en', 'ar']).optional() }), req.body);
  const allowed = config.allowedEmails;
  if (allowed.length && !allowed.some((a) => (a.startsWith('@') ? body.email.endsWith(a) : body.email === a)) && body.email !== config.adminEmail) {
    throw new HttpError(403, 'Registration is closed on this server. Ask the administrator for access.', 'registration_closed');
  }
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(body.email)) throw new HttpError(409, 'An account with this email already exists', 'email_taken');
  const hash = await bcrypt.hash(body.password, 12);
  // With ADMIN_EMAIL set (any public server), only that account becomes admin; otherwise the first account does.
  const isFirst = !config.adminEmail && db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
  const role = (config.adminEmail && body.email === config.adminEmail) || isFirst ? 'admin' : 'student';
  const locale = body.locale || 'fr';
  const id = db.prepare('INSERT INTO users(email, password_hash, name, role, locale, explain_lang) VALUES (?,?,?,?,?,?)')
    .run(body.email, hash, body.name, role, locale, locale).lastInsertRowid;
  createSession(res, id, req.headers['user-agent']);
  req.user = { id };
  audit(req, 'user.register', `user:${id}`, { role });
  res.status(201).json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)) });
}));

r.post('/login', rateLimit(20, 15 * 60000), ah(async (req, res) => {
  const body = validate(z.object({ email: Email, password: z.string().min(1) }), req.body);
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(body.email);
  // Constant-ish time: always run a bcrypt compare.
  const ok = await bcrypt.compare(body.password, u?.password_hash || DUMMY_HASH);
  if (!u || !ok) throw new HttpError(401, 'Incorrect email or password', 'bad_credentials');
  if (u.disabled) throw new HttpError(403, 'This account is disabled', 'disabled');
  createSession(res, u.id, req.headers['user-agent']);
  res.json({ user: publicUser(u) });
}));

r.post('/logout', ah(async (req, res) => {
  if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionHash);
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
}));

r.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user), usage: usageSummary(req.user.id) });
});

r.patch('/me', requireAuth, ah(async (req, res) => {
  const body = validate(z.object({
    name: z.string().trim().min(1).max(100).optional(),
    locale: z.enum(['fr', 'en', 'ar']).optional(),
    explain_lang: z.enum(['fr', 'en', 'ar', 'darija']).optional(),
    daily_goal_min: z.number().int().min(5).max(720).optional(),
    current_semester_id: z.number().int().nullable().optional(),
  }), req.body);
  const keys = Object.keys(body);
  if (keys.length) db.prepare(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => body[k]), req.user.id);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
}));

r.post('/change-password', requireAuth, ah(async (req, res) => {
  const body = validate(z.object({ current: z.string(), next: Password }), req.body);
  if (!(await bcrypt.compare(body.current, req.user.password_hash))) throw new HttpError(400, 'Current password is incorrect', 'bad_credentials');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await bcrypt.hash(body.next, 12), req.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, req.sessionHash);
  audit(req, 'user.password_change', `user:${req.user.id}`);
  res.json({ ok: true });
}));

r.post('/forgot', rateLimit(5, 15 * 60000), ah(async (req, res) => {
  const { email } = validate(z.object({ email: Email }), req.body);
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (u) {
    const token = crypto.randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO password_resets(token_hash, user_id, expires_at) VALUES (?,?,?)')
      .run(sha256(token), u.id, new Date(Date.now() + 3600000).toISOString());
    const link = `${config.appUrl}/reset-password?token=${token}`;
    if (config.smtp) {
      await nodemailer.createTransport(config.smtp).sendMail({
        from: config.mailFrom, to: u.email, subject: 'StudyFlow AI — reset your password',
        text: `Hello ${u.name},\n\nUse this link within one hour to choose a new password:\n${link}\n\nIf you did not ask for this, ignore this email.`,
      });
    } else {
      console.log(`[password reset] SMTP not configured. Reset link for ${u.email}: ${link}`);
    }
  }
  // Same answer whether or not the account exists.
  res.json({ ok: true, delivery: config.smtp ? 'email' : 'server_log' });
}));

r.post('/reset', rateLimit(10, 15 * 60000), ah(async (req, res) => {
  const body = validate(z.object({ token: z.string().min(10), password: Password }), req.body);
  const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > ?').get(sha256(body.token), new Date().toISOString());
  if (!row) throw new HttpError(400, 'This reset link is invalid or has expired', 'bad_token');
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(body.password, 12), row.user_id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE token_hash = ?').run(row.token_hash);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
  })();
  res.json({ ok: true });
}));

export default r;

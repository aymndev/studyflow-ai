// Shared HTTP helpers: auth middleware, ownership checks, validation, SSE, audit.
import crypto from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`, 'not_found');

export const COOKIE = 'sf_session';

export function createSession(res, userId, userAgent) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + config.sessionDays * 86400000);
  db.prepare('INSERT INTO sessions(token_hash, user_id, expires_at, user_agent) VALUES (?,?,?,?)')
    .run(sha256(token), userId, expires.toISOString(), String(userAgent || '').slice(0, 200));
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.isProd && config.appUrl.startsWith('https'), expires, path: '/' });
}

export function loadUser(req, _res, next) {
  const token = req.cookies?.[COOKIE] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || null;
  if (token) {
    const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                            WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`).get(sha256(token), new Date().toISOString());
    if (row) { req.user = row; req.sessionHash = sha256(token); }
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Please sign in', 'unauthorized'));
  next();
}
export function requireAdmin(req, _res, next) {
  if (req.user?.role !== 'admin') return next(new HttpError(403, 'Administrators only', 'forbidden'));
  next();
}

export function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, role: u.role, plan: u.plan, locale: u.locale, explain_lang: u.explain_lang, daily_goal_min: u.daily_goal_min, current_semester_id: u.current_semester_id, created_at: u.created_at };
}

/** Validate req.body (or any object) with a zod schema; throws 400 with a readable message. */
export function validate(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new HttpError(400, `${issue.path.join('.') || 'input'}: ${issue.message}`, 'invalid_input');
  }
  return r.data;
}

// Ownership guards: every query on user content goes through one of these.
export function ownModule(userId, id) {
  const m = db.prepare('SELECT * FROM modules WHERE id = ? AND user_id = ?').get(id, userId);
  if (!m) throw notFound('Module');
  return m;
}
export function ownDocument(userId, id) {
  const d = db.prepare('SELECT * FROM documents WHERE id = ? AND user_id = ?').get(id, userId);
  if (!d) throw notFound('Document');
  return d;
}
export function ownChapter(userId, id) {
  const c = db.prepare('SELECT c.* FROM chapters c JOIN modules m ON m.id = c.module_id WHERE c.id = ? AND m.user_id = ?').get(id, userId);
  if (!c) throw notFound('Chapter');
  return c;
}
export function ownLesson(userId, id) {
  const l = db.prepare(`SELECT l.*, c.module_id, c.document_id, c.title AS chapter_title FROM lessons l JOIN chapters c ON c.id = l.chapter_id
                        JOIN modules m ON m.id = c.module_id WHERE l.id = ? AND m.user_id = ?`).get(id, userId);
  if (!l) throw notFound('Lesson');
  return l;
}

export function audit(req, action, target, meta) {
  db.prepare('INSERT INTO audit_log(actor_id, action, target, meta, ip) VALUES (?,?,?,?,?)')
    .run(req.user?.id ?? null, action, target ?? null, meta ? JSON.stringify(meta) : null, req.ip || null);
}

export function logActivity(userId, kind, { moduleId = null, ref = null, label = null } = {}) {
  db.prepare('INSERT INTO activity(user_id, module_id, kind, ref, label) VALUES (?,?,?,?,?)').run(userId, moduleId, kind, ref, label);
}

/** Server-sent events. Returns { send(event, data), end() }; aborts propagate via `signal`. */
export function sse(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  const ping = setInterval(() => res.write(': ping\n\n'), 15000);
  return {
    signal: controller.signal,
    send(event, data) { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); },
    end() { clearInterval(ping); if (!res.writableEnded) res.end(); },
  };
}

export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

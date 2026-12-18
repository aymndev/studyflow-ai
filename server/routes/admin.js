import { Router } from 'express';
import { z } from 'zod';
import { db, setSetting, json } from '../db.js';
import { ah, validate, audit, notFound, HttpError } from '../http.js';
import { allPlans } from '../services/plans.js';
import { aiEnabled, config } from '../config.js';

const r = Router();

r.get('/overview', (_req, res) => {
  const one = (sql) => db.prepare(sql).get();
  res.json({
    users: one('SELECT COUNT(*) n, SUM(role = \'admin\') admins, SUM(disabled) disabled FROM users'),
    plans: db.prepare('SELECT plan, COUNT(*) n FROM users GROUP BY plan').all(),
    documents: one("SELECT COUNT(*) n, SUM(status = 'ready') ready, SUM(status = 'error') errors, COALESCE(SUM(pages), 0) pages, COALESCE(SUM(size), 0) bytes FROM documents"),
    jobs: db.prepare('SELECT status, COUNT(*) n FROM jobs GROUP BY status').all(),
    ai: { enabled: aiEnabled(), model: config.model, usage_30d: db.prepare("SELECT feature, COUNT(*) calls, SUM(input_tokens) input, SUM(output_tokens) output, SUM(cache_read_tokens) cached FROM ai_usage WHERE created_at >= date('now','-30 days') GROUP BY feature ORDER BY calls DESC").all() },
    signups_14d: db.prepare("SELECT date(created_at) day, COUNT(*) n FROM users WHERE created_at >= date('now','-13 days') GROUP BY day").all(),
    activity_7d: db.prepare("SELECT kind, COUNT(*) n FROM activity WHERE created_at >= date('now','-6 days') GROUP BY kind ORDER BY n DESC").all(),
  });
});

r.get('/users', (req, res) => {
  const q = String(req.query.q || '');
  res.json({ users: db.prepare(`SELECT u.id, u.email, u.name, u.role, u.plan, u.disabled, u.created_at,
                                       (SELECT COUNT(*) FROM documents d WHERE d.user_id = u.id) documents,
                                       (SELECT MAX(created_at) FROM activity a WHERE a.user_id = u.id) last_active
                                FROM users u WHERE u.email LIKE ? OR u.name LIKE ? ORDER BY u.created_at DESC LIMIT 200`).all(`%${q}%`, `%${q}%`) });
});

r.patch('/users/:id', ah(async (req, res) => {
  const b = validate(z.object({ role: z.enum(['student', 'admin']).optional(), plan: z.string().optional(), disabled: z.boolean().optional() }), req.body);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) throw notFound('User');
  if (b.plan && !allPlans()[b.plan]) throw new HttpError(400, `Unknown plan: ${b.plan}`);
  if (u.id === req.user.id && (b.role === 'student' || b.disabled)) throw new HttpError(400, 'You cannot demote or disable your own account');
  const fields = { ...b, ...(b.disabled != null ? { disabled: b.disabled ? 1 : 0 } : {}) };
  const keys = Object.keys(fields);
  if (keys.length) db.prepare(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => fields[k]), u.id);
  if (b.disabled) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  audit(req, 'admin.user_update', `user:${u.id}`, { before: { role: u.role, plan: u.plan, disabled: u.disabled }, after: b });
  res.json({ ok: true });
}));

r.get('/plans', (_req, res) => res.json({ plans: allPlans() }));

const PlanSchema = z.object({
  label: z.string().min(1).max(40),
  price_monthly: z.number().min(0),
  currency: z.string().min(1).max(8),
  limits: z.object({ uploads_per_month: z.number().int().min(0), ai_messages_per_day: z.number().int().min(0), quizzes_per_month: z.number().int().min(0), max_file_mb: z.number().int().min(1).max(500) }),
  features: z.record(z.string(), z.union([z.boolean(), z.string()])),
});

r.put('/plans', ah(async (req, res) => {
  const { plans } = validate(z.object({ plans: z.record(z.string().regex(/^[a-z0-9_]+$/), PlanSchema) }), req.body);
  if (!plans.free) throw new HttpError(400, 'A "free" plan is required');
  const before = allPlans();
  setSetting('plans', plans);
  audit(req, 'admin.plans_update', 'settings:plans', { before, after: plans });
  res.json({ plans });
}));

r.get('/audit', (_req, res) => {
  res.json({ entries: db.prepare(`SELECT a.*, u.email AS actor_email FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 300`).all().map((e) => ({ ...e, meta: json(e.meta) })) });
});

r.get('/documents', (_req, res) => {
  res.json({ documents: db.prepare(`SELECT d.id, d.title, d.status, d.error, d.pages, d.size, d.kind, d.structured_by, d.created_at, u.email FROM documents d JOIN users u ON u.id = d.user_id ORDER BY d.id DESC LIMIT 200`).all() });
});

export default r;

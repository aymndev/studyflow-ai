// Dashboard, notes/highlights/bookmarks, study sessions (Pomodoro), statistics, history.
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { aiEnabled } from '../config.js';
import { ah, validate, ownModule, ownDocument, notFound } from '../http.js';
import { moduleStats } from './academics.js';
import { readiness } from './revision.js';
import { usageSummary } from '../services/plans.js';
import { msg } from '../services/i18n.js';

const r = Router();

// ------------------------------------------------------------------ streaks & time

export function studyDays(userId) {
  return db.prepare(`SELECT DISTINCT day FROM (
      SELECT date(created_at) day FROM activity WHERE user_id = ? AND kind IN ('lesson','quiz','exam','chat','solve','document')
      UNION SELECT date(ended_at) FROM study_sessions WHERE user_id = ?
      UNION SELECT date(reviewed_at) FROM flashcard_reviews WHERE user_id = ?) ORDER BY day DESC`).all(userId, userId, userId).map((r) => r.day);
}
export function streak(days, today = new Date().toISOString().slice(0, 10)) {
  const set = new Set(days);
  let d = new Date(today + 'T00:00:00Z');
  if (!set.has(today)) d = new Date(d.getTime() - 86400000); // today not done yet: streak still alive from yesterday
  let n = 0;
  while (set.has(d.toISOString().slice(0, 10))) { n++; d = new Date(d.getTime() - 86400000); }
  return n;
}

function minutesToday(userId) {
  return db.prepare("SELECT COALESCE(SUM(minutes), 0) m FROM study_sessions WHERE user_id = ? AND date(ended_at) = date('now')").get(userId).m;
}

// ------------------------------------------------------------------ dashboard

r.get('/dashboard', (req, res) => {
  const uid = req.user.id;
  const modules = db.prepare('SELECT * FROM modules WHERE user_id = ? ORDER BY exam_date IS NULL, exam_date, name').all(uid).map((m) => ({ ...m, stats: moduleStats(uid, m.id) }));
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = modules.filter((m) => m.exam_date && m.exam_date >= today).map((m) => ({ module_id: m.id, name: m.name, color: m.color, exam_date: m.exam_date, days_left: Math.round((new Date(m.exam_date) - new Date(today)) / 86400000), progress: m.stats.progress }));
  const recentLessons = db.prepare(`SELECT a.ref AS lesson_id, a.label, a.module_id, MAX(a.created_at) at, m.name AS module_name, m.color
                                    FROM activity a JOIN modules m ON m.id = a.module_id WHERE a.user_id = ? AND a.kind = 'lesson'
                                    GROUP BY a.ref ORDER BY at DESC LIMIT 6`).all(uid);
  const recentDocs = db.prepare(`SELECT d.id, d.title, d.kind, d.status, d.pages, d.module_id, m.name AS module_name, m.color FROM documents d LEFT JOIN modules m ON m.id = d.module_id
                                 WHERE d.user_id = ? ORDER BY d.created_at DESC LIMIT 6`).all(uid);
  const weak = db.prepare(`SELECT cs.concept, cs.module_id, cs.wrong, cs.correct, m.name AS module_name FROM concept_stats cs JOIN modules m ON m.id = cs.module_id
                           WHERE cs.user_id = ? AND cs.wrong > cs.correct ORDER BY (cs.wrong - cs.correct) DESC, cs.last_seen DESC LIMIT 6`).all(uid);
  const weakModules = modules.filter((m) => m.stats.quiz_average != null && m.stats.quiz_average < 60).map((m) => ({ id: m.id, name: m.name, quiz_average: m.stats.quiz_average }));
  const due = db.prepare("SELECT COUNT(*) n FROM flashcards WHERE user_id = ? AND due_at <= datetime('now')").get(uid).n;
  const days = studyDays(uid);
  const minutes = minutesToday(uid);
  const activePlan = db.prepare('SELECT * FROM revision_plans WHERE user_id = ? AND exam_date >= ? ORDER BY exam_date LIMIT 1').get(uid, today);
  const semester = req.user.current_semester_id ? db.prepare('SELECT * FROM org_units WHERE id = ? AND user_id = ?').get(req.user.current_semester_id, uid) : null;

  // Recommendations come from real signals, in order of urgency.
  const rec = [];
  const L = req.user.locale;
  if (activePlan) {
    const next = db.prepare('SELECT * FROM revision_tasks WHERE plan_id = ? AND done = 0 ORDER BY day, position LIMIT 1').get(activePlan.id);
    if (next) rec.push({ kind: 'revision', title: next.title, detail: next.detail, link: `/revision/${activePlan.id}` });
  }
  if (due) rec.push({ kind: 'flashcards', title: msg(L, 'rec_cards', due), detail: msg(L, 'rec_cards_d'), link: '/flashcards' });
  for (const w of weak.slice(0, 2)) rec.push({ kind: 'weak', title: msg(L, 'rec_weak', w.concept), detail: msg(L, 'rec_weak_d', w.module_name, w.wrong), link: `/modules/${w.module_id}?tab=chat&ask=${encodeURIComponent(w.concept)}` });
  for (const u of upcoming.filter((x) => x.days_left <= 7 && !activePlan).slice(0, 1)) rec.push({ kind: 'exam', title: msg(L, 'rec_exam', u.name, u.days_left), detail: msg(L, 'rec_exam_d'), link: `/revision?new=1&module=${u.module_id}` });
  const unstudied = db.prepare(`SELECT l.id, l.title, m.name AS module_name FROM lessons l JOIN chapters c ON c.id = l.chapter_id JOIN modules m ON m.id = c.module_id
                                WHERE m.user_id = ? AND l.id NOT IN (SELECT CAST(ref AS INTEGER) FROM activity WHERE user_id = ? AND kind = 'lesson')
                                ORDER BY m.exam_date IS NULL, m.exam_date, c.position, l.position LIMIT 1`).get(uid, uid);
  if (unstudied) rec.push({ kind: 'lesson', title: msg(L, 'rec_lesson', unstudied.title), detail: unstudied.module_name, link: `/lessons/${unstudied.id}` });

  const week = db.prepare(`SELECT date(ended_at) day, SUM(minutes) minutes FROM study_sessions WHERE user_id = ? AND ended_at >= date('now', '-6 days') GROUP BY day`).all(uid);
  const totals = {
    documents: db.prepare('SELECT COUNT(*) n FROM documents WHERE user_id = ?').get(uid).n,
    lessons_studied: db.prepare("SELECT COUNT(DISTINCT ref) n FROM activity WHERE user_id = ? AND kind = 'lesson'").get(uid).n,
    quizzes: db.prepare('SELECT COUNT(*) n FROM attempts WHERE user_id = ? AND submitted_at IS NOT NULL').get(uid).n,
    cards_reviewed: db.prepare('SELECT COUNT(*) n FROM flashcard_reviews WHERE user_id = ?').get(uid).n,
    minutes_week: Math.round(week.reduce((s, d) => s + d.minutes, 0)),
  };
  res.json({
    user: { name: req.user.name, daily_goal_min: req.user.daily_goal_min },
    semester,
    ai_enabled: aiEnabled(),
    modules,
    upcoming_exams: upcoming,
    recent_lessons: recentLessons,
    recent_documents: recentDocs,
    weak_concepts: weak,
    weak_modules: weakModules,
    flashcards_due: due,
    today: { minutes: Math.round(minutes), goal: req.user.daily_goal_min },
    streak: streak(days),
    week,
    totals,
    active_plan: activePlan ? { id: activePlan.id, title: activePlan.title, exam_date: activePlan.exam_date, readiness: readiness(uid, activePlan) } : null,
    recommendations: rec.slice(0, 6),
    continue_lesson: recentLessons[0] || null,
    usage: usageSummary(uid),
  });
});

// ------------------------------------------------------------------ statistics

r.get('/stats', (req, res) => {
  const uid = req.user.id;
  const daily = db.prepare(`SELECT date(ended_at) day, SUM(minutes) minutes FROM study_sessions WHERE user_id = ? AND ended_at >= date('now', '-27 days') GROUP BY day ORDER BY day`).all(uid);
  const byModule = db.prepare(`SELECT m.id, m.name, m.color, COALESCE(SUM(s.minutes), 0) minutes FROM modules m LEFT JOIN study_sessions s ON s.module_id = m.id AND s.ended_at >= date('now', '-6 days')
                               WHERE m.user_id = ? GROUP BY m.id ORDER BY minutes DESC`).all(uid);
  const scores = db.prepare(`SELECT date(a.submitted_at) day, m.name module, ROUND(a.score * 100.0 / NULLIF(a.max_score, 0)) pct, z.kind
                             FROM attempts a JOIN quizzes z ON z.id = a.quiz_id LEFT JOIN modules m ON m.id = z.module_id
                             WHERE a.user_id = ? AND a.submitted_at IS NOT NULL ORDER BY a.submitted_at DESC LIMIT 30`).all(uid).reverse();
  const concepts = db.prepare(`SELECT cs.concept, cs.correct, cs.wrong, cs.streak_wrong, m.name module FROM concept_stats cs JOIN modules m ON m.id = cs.module_id
                               WHERE cs.user_id = ? ORDER BY (cs.wrong - cs.correct) DESC LIMIT 40`).all(uid);
  const modules = db.prepare('SELECT id, name, color FROM modules WHERE user_id = ?').all(uid).map((m) => ({ ...m, stats: moduleStats(uid, m.id) }));
  const days = studyDays(uid);
  res.json({
    daily, by_module: byModule, scores, modules,
    strong_concepts: concepts.filter((c) => c.correct > c.wrong).sort((a, b) => b.correct - a.correct).slice(0, 10),
    weak_concepts: concepts.filter((c) => c.wrong >= c.correct && c.wrong > 0).slice(0, 12),
    streak: streak(days), active_days: days.length,
  });
});

r.get('/history', (req, res) => {
  res.json({ activity: db.prepare(`SELECT a.*, m.name AS module_name, m.color FROM activity a LEFT JOIN modules m ON m.id = a.module_id
                                   WHERE a.user_id = ? AND a.kind != 'module_open' ORDER BY a.created_at DESC LIMIT 200`).all(req.user.id) });
});

// ------------------------------------------------------------------ study sessions (Pomodoro / focus)

r.post('/sessions', ah(async (req, res) => {
  const b = validate(z.object({ minutes: z.number().min(0.5).max(600), module_id: z.number().int().nullable().optional(), kind: z.enum(['pomodoro', 'focus', 'free']).default('pomodoro'), started_at: z.string().optional() }), req.body);
  if (b.module_id) ownModule(req.user.id, b.module_id);
  const started = b.started_at ? new Date(b.started_at) : new Date(Date.now() - b.minutes * 60000);
  db.prepare('INSERT INTO study_sessions(user_id, module_id, kind, minutes, started_at) VALUES (?,?,?,?,?)')
    .run(req.user.id, b.module_id ?? null, b.kind, b.minutes, started.toISOString().replace('T', ' ').slice(0, 19));
  res.status(201).json({ today_minutes: Math.round(minutesToday(req.user.id)) });
}));

// ------------------------------------------------------------------ notes, highlights, bookmarks, saved explanations

const NoteBody = z.object({
  kind: z.enum(['note', 'highlight', 'bookmark', 'explanation', 'favorite_exercise']).default('note'),
  title: z.string().max(300).nullable().optional(),
  content: z.string().max(100000).default(''),
  module_id: z.number().int().nullable().optional(),
  document_id: z.number().int().nullable().optional(),
  page_no: z.number().int().nullable().optional(),
});

r.get('/notes', (req, res) => {
  const where = ['n.user_id = ?'];
  const args = [req.user.id];
  for (const k of ['module_id', 'document_id']) if (req.query[k]) { where.push(`n.${k} = ?`); args.push(Number(req.query[k])); }
  if (req.query.kind) { where.push('n.kind = ?'); args.push(String(req.query.kind)); }
  if (req.query.q) { where.push('(n.title LIKE ? OR n.content LIKE ?)'); args.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  res.json({ notes: db.prepare(`SELECT n.*, m.name AS module_name, m.color, d.title AS document_title FROM notes n
                                LEFT JOIN modules m ON m.id = n.module_id LEFT JOIN documents d ON d.id = n.document_id
                                WHERE ${where.join(' AND ')} ORDER BY n.updated_at DESC LIMIT 300`).all(...args) });
});

r.post('/notes', ah(async (req, res) => {
  const b = validate(NoteBody, req.body);
  if (b.module_id) ownModule(req.user.id, b.module_id);
  if (b.document_id) { const d = ownDocument(req.user.id, b.document_id); b.module_id = b.module_id ?? d.module_id; }
  const id = db.prepare('INSERT INTO notes(user_id, module_id, document_id, page_no, kind, title, content) VALUES (?,?,?,?,?,?,?)')
    .run(req.user.id, b.module_id ?? null, b.document_id ?? null, b.page_no ?? null, b.kind, b.title ?? null, b.content).lastInsertRowid;
  res.status(201).json({ note: db.prepare('SELECT * FROM notes WHERE id = ?').get(id) });
}));

r.patch('/notes/:id', ah(async (req, res) => {
  const b = validate(NoteBody.partial(), req.body);
  const keys = Object.keys(b).filter((k) => ['title', 'content', 'kind'].includes(k));
  const n = db.prepare(`UPDATE notes SET ${[...keys.map((k) => `${k} = ?`), "updated_at = datetime('now')"].join(', ')} WHERE id = ? AND user_id = ?`).run(...keys.map((k) => b[k]), req.params.id, req.user.id).changes;
  if (!n) throw notFound('Note');
  res.json({ ok: true });
}));

r.delete('/notes/:id', ah(async (req, res) => {
  const n = db.prepare('DELETE FROM notes WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id).changes;
  if (!n) throw notFound('Note');
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ sync: everything a device needs to work offline

r.get('/sync', (req, res) => {
  const uid = req.user.id;
  const since = String(req.query.since || '1970-01-01 00:00:00');
  res.json({
    server_time: new Date().toISOString().replace('T', ' ').slice(0, 19),
    modules: db.prepare('SELECT * FROM modules WHERE user_id = ?').all(uid),
    notes: db.prepare('SELECT * FROM notes WHERE user_id = ? AND updated_at > ?').all(uid, since),
    flashcards: db.prepare('SELECT * FROM flashcards WHERE user_id = ?').all(uid),
  });
});

export default r;

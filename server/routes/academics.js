import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { ah, validate, ownModule, ownChapter, ownLesson, notFound, HttpError, logActivity } from '../http.js';

const r = Router();

// ---------------- organisation tree: university > faculty > department > year > semester
const KINDS = ['university', 'faculty', 'department', 'year', 'semester'];

r.get('/org', (req, res) => {
  res.json({ units: db.prepare('SELECT * FROM org_units WHERE user_id = ? ORDER BY kind, name').all(req.user.id) });
});

r.post('/org', ah(async (req, res) => {
  const b = validate(z.object({ kind: z.enum(KINDS), name: z.string().trim().min(1).max(160), parent_id: z.number().int().nullable().optional() }), req.body);
  if (b.parent_id) {
    const parent = db.prepare('SELECT * FROM org_units WHERE id = ? AND user_id = ?').get(b.parent_id, req.user.id);
    if (!parent) throw notFound('Parent unit');
    if (KINDS.indexOf(parent.kind) >= KINDS.indexOf(b.kind)) throw new HttpError(400, `A ${b.kind} cannot be placed under a ${parent.kind}`);
  }
  const id = db.prepare('INSERT INTO org_units(user_id, parent_id, kind, name) VALUES (?,?,?,?)').run(req.user.id, b.parent_id ?? null, b.kind, b.name).lastInsertRowid;
  res.status(201).json({ unit: db.prepare('SELECT * FROM org_units WHERE id = ?').get(id) });
}));

r.patch('/org/:id', ah(async (req, res) => {
  const b = validate(z.object({ name: z.string().trim().min(1).max(160) }), req.body);
  const n = db.prepare('UPDATE org_units SET name = ? WHERE id = ? AND user_id = ?').run(b.name, req.params.id, req.user.id).changes;
  if (!n) throw notFound('Unit');
  res.json({ ok: true });
}));

r.delete('/org/:id', ah(async (req, res) => {
  const n = db.prepare('DELETE FROM org_units WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id).changes;
  if (!n) throw notFound('Unit');
  res.json({ ok: true });
}));

// ---------------- modules
const ModuleBody = z.object({
  name: z.string().trim().min(1).max(160),
  code: z.string().trim().max(40).nullable().optional(),
  professor: z.string().trim().max(120).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().max(30).optional(),
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  semester_id: z.number().int().nullable().optional(),
});

function moduleStats(userId, moduleId) {
  const q = (sql, ...a) => db.prepare(sql).get(...a);
  const docs = q('SELECT COUNT(*) n, SUM(status = \'ready\') ready FROM documents WHERE module_id = ?', moduleId);
  const chapters = q('SELECT COUNT(*) n FROM chapters WHERE module_id = ?', moduleId).n;
  const lessons = q('SELECT COUNT(*) n FROM lessons l JOIN chapters c ON c.id = l.chapter_id WHERE c.module_id = ?', moduleId).n;
  const studied = q(`SELECT COUNT(DISTINCT ref) n FROM activity WHERE user_id = ? AND module_id = ? AND kind = 'lesson'`, userId, moduleId).n;
  const cards = q('SELECT COUNT(*) n, SUM(reps > 0) learned, SUM(due_at <= datetime(\'now\')) due FROM flashcards WHERE user_id = ? AND module_id = ?', userId, moduleId);
  const quiz = q(`SELECT AVG(a.score * 100.0 / NULLIF(a.max_score, 0)) avg, COUNT(*) n FROM attempts a JOIN quizzes z ON z.id = a.quiz_id
                  WHERE a.user_id = ? AND z.module_id = ? AND a.submitted_at IS NOT NULL`, userId, moduleId);
  const minutes = q('SELECT COALESCE(SUM(minutes), 0) m FROM study_sessions WHERE user_id = ? AND module_id = ?', userId, moduleId).m;
  // Progress blends coverage (lessons opened), retention (cards learned) and mastery (quiz average).
  const coverage = lessons ? studied / lessons : 0;
  const retention = cards.n ? (cards.learned || 0) / cards.n : null;
  const mastery = quiz.n ? quiz.avg / 100 : null;
  const parts = [coverage, retention, mastery].filter((x) => x != null);
  const progress = Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
  return {
    documents: docs.n, documents_ready: docs.ready || 0, chapters, lessons, lessons_studied: studied,
    flashcards: cards.n, flashcards_due: cards.due || 0, quiz_average: quiz.n ? Math.round(quiz.avg) : null, quizzes_taken: quiz.n,
    minutes: Math.round(minutes), progress: Math.min(100, progress || 0),
  };
}
export { moduleStats };

r.get('/modules', (req, res) => {
  const mods = db.prepare('SELECT * FROM modules WHERE user_id = ? ORDER BY exam_date IS NULL, exam_date, name').all(req.user.id);
  res.json({ modules: mods.map((m) => ({ ...m, stats: moduleStats(req.user.id, m.id) })) });
});

r.post('/modules', ah(async (req, res) => {
  const b = validate(ModuleBody, req.body);
  const id = db.prepare(`INSERT INTO modules(user_id, semester_id, name, code, professor, color, icon, exam_date, description)
                         VALUES (?,?,?,?,?,?,?,?,?)`).run(req.user.id, b.semester_id ?? null, b.name, b.code ?? null, b.professor ?? null,
    b.color || '#6366f1', b.icon || 'book', b.exam_date ?? null, b.description ?? null).lastInsertRowid;
  res.status(201).json({ module: db.prepare('SELECT * FROM modules WHERE id = ?').get(id) });
}));

r.get('/modules/:id', ah(async (req, res) => {
  const m = ownModule(req.user.id, req.params.id);
  const chapters = db.prepare('SELECT * FROM chapters WHERE module_id = ? ORDER BY position, id').all(m.id);
  const lessons = db.prepare(`SELECT l.* FROM lessons l JOIN chapters c ON c.id = l.chapter_id WHERE c.module_id = ? ORDER BY l.position, l.id`).all(m.id);
  const studied = new Set(db.prepare(`SELECT DISTINCT ref FROM activity WHERE user_id = ? AND module_id = ? AND kind = 'lesson'`).all(req.user.id, m.id).map((x) => Number(x.ref)));
  const byChapter = {};
  for (const l of lessons) (byChapter[l.chapter_id] ||= []).push({ ...l, studied: studied.has(l.id) });
  const documents = db.prepare('SELECT id, title, filename, kind, pages, status, progress, error, structured_by, pending_ocr_pages, ocr_pages, summary, created_at FROM documents WHERE module_id = ? ORDER BY created_at DESC').all(m.id);
  const counts = Object.fromEntries(db.prepare('SELECT kind, COUNT(*) n FROM knowledge_items WHERE module_id = ? GROUP BY kind').all(m.id).map((x) => [x.kind, x.n]));
  const resources = db.prepare('SELECT * FROM resources WHERE module_id = ? ORDER BY created_at DESC').all(m.id);
  logActivity(req.user.id, 'module_open', { moduleId: m.id, ref: String(m.id), label: m.name });
  res.json({
    module: m,
    stats: moduleStats(req.user.id, m.id),
    chapters: chapters.map((c) => ({ ...c, lessons: byChapter[c.id] || [] })),
    documents,
    knowledge_counts: counts,
    resources,
  });
}));

r.patch('/modules/:id', ah(async (req, res) => {
  const m = ownModule(req.user.id, req.params.id);
  const b = validate(ModuleBody.partial(), req.body);
  const keys = Object.keys(b);
  if (keys.length) db.prepare(`UPDATE modules SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => b[k]), m.id);
  res.json({ module: db.prepare('SELECT * FROM modules WHERE id = ?').get(m.id) });
}));

r.delete('/modules/:id', ah(async (req, res) => {
  const m = ownModule(req.user.id, req.params.id);
  db.prepare('DELETE FROM pages_fts WHERE module_id = ?').run(m.id);
  db.prepare('DELETE FROM modules WHERE id = ?').run(m.id);
  res.json({ ok: true });
}));

// ---------------- knowledge items (definitions, formulas, examples, exercises, concepts)
r.get('/modules/:id/knowledge', ah(async (req, res) => {
  const m = ownModule(req.user.id, req.params.id);
  const kind = req.query.kind;
  const rows = db.prepare(`SELECT k.*, d.title AS document_title FROM knowledge_items k LEFT JOIN documents d ON d.id = k.document_id
                           WHERE k.module_id = ? ${kind ? 'AND k.kind = ?' : ''} ORDER BY k.document_id, k.page_no`).all(...(kind ? [m.id, kind] : [m.id]));
  res.json({ items: rows.map((r) => ({ ...r, extra: r.extra ? JSON.parse(r.extra) : null })) });
}));

// ---------------- chapters & lessons (manual edits on top of automatic structure)
r.post('/modules/:id/chapters', ah(async (req, res) => {
  const m = ownModule(req.user.id, req.params.id);
  const b = validate(z.object({ title: z.string().trim().min(1).max(200) }), req.body);
  const pos = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 p FROM chapters WHERE module_id = ?').get(m.id).p;
  const id = db.prepare('INSERT INTO chapters(module_id, title, position) VALUES (?,?,?)').run(m.id, b.title, pos).lastInsertRowid;
  res.status(201).json({ chapter: db.prepare('SELECT * FROM chapters WHERE id = ?').get(id) });
}));
r.patch('/chapters/:id', ah(async (req, res) => {
  const c = ownChapter(req.user.id, req.params.id);
  const b = validate(z.object({ title: z.string().trim().min(1).max(200).optional(), position: z.number().int().optional() }), req.body);
  if (b.title) db.prepare('UPDATE chapters SET title = ? WHERE id = ?').run(b.title, c.id);
  if (b.position != null) db.prepare('UPDATE chapters SET position = ? WHERE id = ?').run(b.position, c.id);
  res.json({ ok: true });
}));
r.delete('/chapters/:id', ah(async (req, res) => {
  const c = ownChapter(req.user.id, req.params.id);
  db.prepare('DELETE FROM chapters WHERE id = ?').run(c.id);
  res.json({ ok: true });
}));
r.post('/chapters/:id/lessons', ah(async (req, res) => {
  const c = ownChapter(req.user.id, req.params.id);
  const b = validate(z.object({ title: z.string().trim().min(1).max(200), page_start: z.number().int().optional(), page_end: z.number().int().optional() }), req.body);
  const pos = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 p FROM lessons WHERE chapter_id = ?').get(c.id).p;
  const id = db.prepare('INSERT INTO lessons(chapter_id, title, position, page_start, page_end) VALUES (?,?,?,?,?)').run(c.id, b.title, pos, b.page_start ?? null, b.page_end ?? null).lastInsertRowid;
  res.status(201).json({ lesson: db.prepare('SELECT * FROM lessons WHERE id = ?').get(id) });
}));
r.patch('/lessons/:id', ah(async (req, res) => {
  const l = ownLesson(req.user.id, req.params.id);
  const b = validate(z.object({ title: z.string().trim().min(1).max(200) }), req.body);
  db.prepare('UPDATE lessons SET title = ? WHERE id = ?').run(b.title, l.id);
  res.json({ ok: true });
}));
r.delete('/lessons/:id', ah(async (req, res) => {
  const l = ownLesson(req.user.id, req.params.id);
  db.prepare('DELETE FROM lessons WHERE id = ?').run(l.id);
  res.json({ ok: true });
}));

// ---------------- resources (video / audio / links attached to a module)
r.post('/modules/:id/resources', ah(async (req, res) => {
  const m = ownModule(req.user.id, req.params.id);
  const b = validate(z.object({ title: z.string().trim().min(1).max(200), url: z.string().url().refine((u) => /^https:\/\//.test(u), 'must be https'), kind: z.enum(['video', 'audio', 'link']).default('video') }), req.body);
  const id = db.prepare('INSERT INTO resources(user_id, module_id, kind, title, url) VALUES (?,?,?,?,?)').run(req.user.id, m.id, b.kind, b.title, b.url).lastInsertRowid;
  res.status(201).json({ resource: db.prepare('SELECT * FROM resources WHERE id = ?').get(id) });
}));
r.delete('/resources/:id', ah(async (req, res) => {
  const n = db.prepare('DELETE FROM resources WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id).changes;
  if (!n) throw notFound('Resource');
  res.json({ ok: true });
}));

export default r;

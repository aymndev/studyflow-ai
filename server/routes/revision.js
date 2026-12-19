// Emergency "Rattrapage" mode: a realistic revision plan (up to 3 days) before an exam.
import { Router } from 'express';
import { z } from 'zod';
import { db, json } from '../db.js';
import { aiEnabled } from '../config.js';
import { ah, validate, ownModule, HttpError, notFound, logActivity } from '../http.js';
import { parseStructured, languageInstruction } from '../services/llm.js';
import { buildFtsQuery } from '../services/retrieval.js';
import { requireFeature } from '../services/plans.js';
import { msg } from '../services/i18n.js';

const r = Router();

const PlanBody = z.object({
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hours_per_day: z.number().min(1).max(14),
  module_ids: z.array(z.number().int()).min(1).max(6),
  level: z.enum(['weak', 'average', 'good']),
  difficult_chapter_ids: z.array(z.number().int()).default([]),
  lang: z.enum(['fr', 'en', 'ar', 'darija']).optional(),
});

/** Score chapters by importance using real course data. Exported for tests. */
export function prioritizeChapters(userId, moduleIds, difficultIds, locale = 'fr') {
  const difficult = new Set(difficultIds);
  const chapters = [];
  for (const mid of moduleIds) {
    const rows = db.prepare(`SELECT c.*, m.name AS module_name,
                               (SELECT COUNT(*) FROM knowledge_items k WHERE k.chapter_id = c.id) AS items,
                               (SELECT COUNT(*) FROM lessons l WHERE l.chapter_id = c.id) AS lessons,
                               (SELECT d.kind FROM documents d WHERE d.id = c.document_id) AS doc_kind
                             FROM chapters c JOIN modules m ON m.id = c.module_id WHERE c.module_id = ? ORDER BY c.position`).all(mid);
    const examDocs = db.prepare("SELECT id FROM documents WHERE module_id = ? AND kind = 'exam' AND status = 'ready'").all(mid).map((d) => d.id);
    const official = db.prepare("SELECT questions FROM quizzes WHERE module_id = ? AND user_id = ? AND origin = 'official'").all(mid, userId).flatMap((q) => json(q.questions, []));
    const weak = db.prepare('SELECT concept, wrong, correct FROM concept_stats WHERE user_id = ? AND module_id = ? AND wrong > correct').all(userId, mid);
    const studied = new Set(db.prepare("SELECT DISTINCT ref FROM activity WHERE user_id = ? AND module_id = ? AND kind = 'lesson'").all(userId, mid).map((x) => Number(x.ref)));
    const maxItems = Math.max(1, ...rows.map((c) => c.items));
    for (const c of rows) {
      let score = 1;
      const reasons = [];
      const flags = { difficult: difficult.has(c.id), weak: false, practice: ['td', 'tp', 'exam'].includes(c.doc_kind) };
      if (flags.difficult) { score += 2; reasons.push(msg(locale, 'r_difficult')); }
      // Course chapters first when signals tie: exercise series are practised after the theory they use.
      if (!flags.practice) score += 0.5;
      // Appears in past exams? Full-text match of the chapter title inside exam documents and official questions.
      const q = buildFtsQuery(c.title.replace(/^(chapitre|chapter|partie)\s*\w+\s*[:\-]?/i, ''));
      let examHits = 0;
      if (q && examDocs.length) {
        examHits = db.prepare(`SELECT COUNT(*) n FROM pages_fts WHERE pages_fts MATCH ? AND document_id IN (${examDocs.map(() => '?').join(',')})`).get(q, ...examDocs).n;
      }
      const titleWords = c.title.toLowerCase().split(/\W+/).filter((w) => w.length > 4);
      examHits += official.filter((oq) => titleWords.some((w) => (oq.concept + ' ' + oq.prompt).toLowerCase().includes(w))).length;
      if (examHits) { score += Math.min(3, 1 + examHits * 0.5); reasons.push(msg(locale, 'r_exams', examHits)); }
      const weakHits = weak.filter((w) => titleWords.some((t) => w.concept.toLowerCase().includes(t))).length;
      if (weakHits) { score += 1.5; flags.weak = true; reasons.push(msg(locale, 'r_weak')); }
      score += (c.items / maxItems) * 1;
      const chLessons = db.prepare('SELECT id FROM lessons WHERE chapter_id = ?').all(c.id).map((l) => l.id);
      const coverage = chLessons.length ? chLessons.filter((id) => studied.has(id)).length / chLessons.length : 0;
      if (coverage < 0.3) { score += 0.5; reasons.push(msg(locale, 'r_unstudied')); }
      chapters.push({ ...c, score, reasons, coverage, flags });
    }
  }
  chapters.sort((a, b) => b.score - a.score);
  const n = chapters.length;
  chapters.forEach((c, i) => { c.priority = i < Math.ceil(n * 0.25) ? 'critical' : i < Math.ceil(n * 0.5) ? 'high' : i < Math.ceil(n * 0.8) ? 'medium' : 'low'; });
  return chapters;
}

/** Deterministic 3-phase plan fitted to the available minutes. Exported for tests. */
export function buildPlan({ days, minutesPerDay, chapters, modules, level, locale = 'fr' }) {
  const t = (key, ...a) => msg(locale, key, ...a);
  const tasks = [];
  const add = (day, t) => tasks.push({ day, ...t });
  const learnFactor = level === 'weak' ? 1.4 : level === 'good' ? 0.7 : 1;
  const ranked = chapters.filter((c) => c.priority !== 'low' || chapters.length <= 6);
  const phases = days === 1 ? [[1, 2, 3]] : days === 2 ? [[1], [2, 3]] : [[1], [2], [3]];

  phases.forEach((phaseSet, idx) => {
    const day = idx + 1;
    let budget = minutesPerDay;
    const push = (t) => { if (t.minutes <= budget || t.priority === 'critical') { budget -= t.minutes; add(day, t); } };
    if (phaseSet.includes(1)) {
      for (const m of modules) push({ kind: 'flashcards', title: t('t_cards', m.name), detail: t('d_cards'), priority: 'critical', minutes: 25, module_id: m.id });
      for (const c of ranked) {
        if (c.priority === 'low' && budget < 60) continue;
        if (c.flags?.practice) {
          push({ kind: 'learn', title: t('t_practice', c.title), detail: t('d_practice'), priority: c.priority, minutes: Math.round(40 * learnFactor), module_id: c.module_id, chapter_id: c.id });
          continue;
        }
        push({ kind: 'learn', title: t('t_learn', c.title), detail: t('d_learn', c.reasons.join(', ')), priority: c.priority, minutes: Math.round((c.priority === 'critical' ? 50 : 35) * learnFactor), module_id: c.module_id, chapter_id: c.id });
        if (c.priority === 'critical' || c.priority === 'high') push({ kind: 'quiz', title: t('t_basic', c.title), detail: t('d_basic'), priority: c.priority, minutes: 20, module_id: c.module_id, chapter_id: c.id });
      }
    }
    if (phaseSet.includes(2)) {
      for (const c of ranked.filter((x) => (x.priority === 'critical' || x.priority === 'high') && !x.flags?.practice)) {
        push({ kind: 'quiz', title: t('t_hard', c.title), detail: t('d_hard'), priority: c.priority, minutes: 35, module_id: c.module_id, chapter_id: c.id });
      }
      for (const m of modules) {
        push({ kind: 'mistakes', title: t('t_mistakes', m.name), detail: t('d_mistakes'), priority: 'high', minutes: 25, module_id: m.id });
        push({ kind: 'timed_quiz', title: t('t_timed', m.name), detail: t('d_timed'), priority: 'high', minutes: 25, module_id: m.id });
      }
      for (const c of ranked.filter((x) => x.flags?.weak || x.flags?.difficult)) {
        push({ kind: 'learn', title: t('t_restudy', c.title), detail: t('d_restudy'), priority: 'high', minutes: 30, module_id: c.module_id, chapter_id: c.id });
      }
    }
    if (phaseSet.includes(3)) {
      for (const m of modules) {
        push({ kind: 'exam', title: t('t_exam', m.name), detail: m.hasOfficial ? t('d_exam_official') : t('d_exam_ai'), priority: 'critical', minutes: 90, module_id: m.id });
        push({ kind: 'flashcards', title: t('t_sheet', m.name), detail: t('d_sheet'), priority: 'critical', minutes: 20, module_id: m.id });
      }
      for (const c of ranked.filter((x) => x.priority === 'critical' && !x.flags?.practice)) push({ kind: 'review', title: t('t_rapid', c.title), detail: t('d_rapid'), priority: 'critical', minutes: 15, module_id: c.module_id, chapter_id: c.id });
      push({ kind: 'readiness', title: t('t_ready'), detail: t('d_ready'), priority: 'high', minutes: 20 });
    }
  });
  return tasks.map((t, i) => ({ ...t, position: i }));
}

const RefineSchema = z.object({ tasks: z.array(z.object({ index: z.number().int(), detail: z.string() })) });

r.post('/', ah(async (req, res) => {
  const b = validate(PlanBody, req.body);
  requireFeature(req.user.id, 'revision');
  const modules = b.module_ids.map((id) => ownModule(req.user.id, id));
  const today = new Date(new Date().toISOString().slice(0, 10));
  const exam = new Date(b.exam_date);
  const daysLeft = Math.round((exam - today) / 86400000);
  if (daysLeft < 1) throw new HttpError(400, 'The exam date must be at least tomorrow');
  const days = Math.min(3, daysLeft);
  const chapters = prioritizeChapters(req.user.id, b.module_ids, b.difficult_chapter_ids, req.user.locale);
  if (!chapters.length) throw new HttpError(422, 'The selected modules have no chapters yet. Upload and process course PDFs first.');
  const mods = modules.map((m) => ({ ...m, hasOfficial: !!db.prepare("SELECT 1 FROM quizzes WHERE module_id = ? AND origin = 'official'").get(m.id) }));
  const tasks = buildPlan({ days, minutesPerDay: Math.round(b.hours_per_day * 60), chapters, modules: mods, level: b.level, locale: req.user.locale });

  let generatedBy = 'rules';
  if (aiEnabled()) {
    // Ground each task's focus in the chapter's own summary and extracted definitions/formulas.
    try {
      const facts = chapters.slice(0, 20).map((c) => {
        const items = db.prepare("SELECT kind, title FROM knowledge_items WHERE chapter_id = ? AND kind IN ('definition','formula','concept','exercise') LIMIT 12").all(c.id);
        return `<chapter id="${c.id}" module="${c.module_name}" priority="${c.priority}">${c.title}\nSummary: ${c.summary || '-'}\nItems: ${items.map((i) => `${i.kind}: ${i.title}`).join('; ') || '-'}</chapter>`;
      }).join('\n');
      const out = await parseStructured({
        system: `You are a study coach preparing a student for a university exam in ${days} day(s). For each task, write a short concrete "detail" (1-2 sentences): exactly what to focus on, using ONLY the chapter summaries and items given. Do not invent topics. Do not promise any exam result.\n${languageInstruction(b.lang || req.user.explain_lang)}`,
        schema: RefineSchema,
        feature: 'revision',
        userId: req.user.id,
        effort: 'low',
        maxTokens: 16000,
        messages: [{ role: 'user', content: `${facts}\n\nStudent level: ${b.level}. Hours per day: ${b.hours_per_day}.\nTasks:\n${tasks.map((t, i) => `${i}. [day ${t.day}] ${t.kind} — ${t.title}${t.chapter_id ? ` (chapter ${t.chapter_id})` : ''}`).join('\n')}` }],
      });
      for (const t of out.tasks) if (tasks[t.index] && t.detail.trim()) tasks[t.index].detail = t.detail.trim();
      generatedBy = 'ai';
    } catch (e) { console.warn('revision refine failed:', e.message); }
  }

  const planId = db.transaction(() => {
    const id = db.prepare('INSERT INTO revision_plans(user_id, title, exam_date, hours_per_day, module_ids, level, difficult, generated_by) VALUES (?,?,?,?,?,?,?,?)')
      .run(req.user.id, msg(req.user.locale, 'plan_title', modules.map((m) => m.name).join(', ')), b.exam_date, b.hours_per_day, JSON.stringify(b.module_ids), b.level, JSON.stringify(b.difficult_chapter_ids), generatedBy).lastInsertRowid;
    const ins = db.prepare('INSERT INTO revision_tasks(plan_id, day, position, title, detail, kind, priority, minutes, module_id, chapter_id) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (const t of tasks) ins.run(id, t.day, t.position, t.title, t.detail, t.kind, t.priority, t.minutes, t.module_id ?? null, t.chapter_id ?? null);
    return id;
  })();
  logActivity(req.user.id, 'revision_plan', { ref: String(planId), label: msg(req.user.locale, 'plan_label', days) });
  res.status(201).json({ plan_id: Number(planId) });
}));

r.get('/', (req, res) => {
  res.json({ plans: db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM revision_tasks t WHERE t.plan_id = p.id) total,
                                       (SELECT COUNT(*) FROM revision_tasks t WHERE t.plan_id = p.id AND t.done = 1) done
                                FROM revision_plans p WHERE p.user_id = ? ORDER BY p.created_at DESC`).all(req.user.id) });
});

function ownPlan(userId, id) {
  const p = db.prepare('SELECT * FROM revision_plans WHERE id = ? AND user_id = ?').get(id, userId);
  if (!p) throw notFound('Plan');
  return p;
}

/** Readiness: tasks completed, quiz performance since the plan started, and flashcard retention. Never a promise. */
export function readiness(userId, plan) {
  const moduleIds = json(plan.module_ids, []);
  const ph = moduleIds.map(() => '?').join(',');
  const t = db.prepare('SELECT COUNT(*) total, SUM(done) done, SUM(CASE WHEN priority = \'critical\' THEN 1 ELSE 0 END) crit, SUM(CASE WHEN priority = \'critical\' AND done = 1 THEN 1 ELSE 0 END) crit_done FROM revision_tasks WHERE plan_id = ?').get(plan.id);
  const quiz = db.prepare(`SELECT AVG(a.score * 100.0 / NULLIF(a.max_score, 0)) avg, COUNT(*) n FROM attempts a JOIN quizzes z ON z.id = a.quiz_id
                           WHERE a.user_id = ? AND z.module_id IN (${ph}) AND a.submitted_at >= ?`).get(userId, ...moduleIds, plan.created_at);
  const cards = db.prepare(`SELECT COUNT(*) n, SUM(reps > 0 AND lapses <= 2) ok FROM flashcards WHERE user_id = ? AND module_id IN (${ph})`).get(userId, ...moduleIds);
  const taskScore = t.total ? (0.5 * (t.done || 0) / t.total + 0.5 * (t.crit ? (t.crit_done || 0) / t.crit : 1)) : 0;
  const quizScore = quiz.n ? quiz.avg / 100 : null;
  const cardScore = cards.n ? (cards.ok || 0) / cards.n : null;
  const parts = [[taskScore, 0.4], [quizScore, 0.35], [cardScore, 0.25]].filter(([v]) => v != null);
  const wsum = parts.reduce((s, [, w]) => s + w, 0);
  const score = Math.round((parts.reduce((s, [v, w]) => s + v * w, 0) / (wsum || 1)) * 100);
  const weak = db.prepare(`SELECT concept, wrong, correct FROM concept_stats WHERE user_id = ? AND module_id IN (${ph}) AND wrong > correct ORDER BY wrong - correct DESC LIMIT 6`).all(userId, ...moduleIds);
  return {
    score,
    label: score >= 75 ? 'well_prepared' : score >= 50 ? 'on_track' : score >= 25 ? 'needs_work' : 'just_started',
    tasks: { total: t.total, done: t.done || 0, critical: t.crit || 0, critical_done: t.crit_done || 0 },
    quiz_average: quiz.n ? Math.round(quiz.avg) : null, quizzes: quiz.n,
    flashcard_retention: cards.n ? Math.round((cards.ok / cards.n) * 100) : null,
    remaining_weaknesses: weak.map((w) => w.concept),
  };
}

r.get('/:id', ah(async (req, res) => {
  const p = ownPlan(req.user.id, req.params.id);
  const tasks = db.prepare(`SELECT t.*, m.name AS module_name, m.color AS module_color, c.title AS chapter_title,
                              (SELECT l.id FROM lessons l WHERE l.chapter_id = t.chapter_id ORDER BY l.position LIMIT 1) AS first_lesson_id
                            FROM revision_tasks t LEFT JOIN modules m ON m.id = t.module_id LEFT JOIN chapters c ON c.id = t.chapter_id
                            WHERE t.plan_id = ? ORDER BY t.day, t.position`).all(p.id);
  const chapters = prioritizeChapters(req.user.id, json(p.module_ids, []), json(p.difficult, []), req.user.locale).map((c) => ({ id: c.id, title: c.title, module_name: c.module_name, priority: c.priority, reasons: c.reasons }));
  res.json({ plan: { ...p, module_ids: json(p.module_ids, []), difficult: json(p.difficult, []) }, tasks, chapters, readiness: readiness(req.user.id, p) });
}));

r.patch('/tasks/:tid', ah(async (req, res) => {
  const t = db.prepare('SELECT t.* FROM revision_tasks t JOIN revision_plans p ON p.id = t.plan_id WHERE t.id = ? AND p.user_id = ?').get(req.params.tid, req.user.id);
  if (!t) throw notFound('Task');
  const { done } = validate(z.object({ done: z.boolean() }), req.body);
  db.prepare("UPDATE revision_tasks SET done = ?, done_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id = ?").run(done ? 1 : 0, done ? 1 : 0, t.id);
  res.json({ ok: true });
}));

r.delete('/:id', ah(async (req, res) => {
  const p = ownPlan(req.user.id, req.params.id);
  db.prepare('DELETE FROM revision_plans WHERE id = ?').run(p.id);
  res.json({ ok: true });
}));

export default r;

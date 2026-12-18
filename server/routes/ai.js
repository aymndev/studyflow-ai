import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db, json } from '../db.js';
import { aiEnabled, config } from '../config.js';
import { ah, validate, ownModule, ownLesson, ownDocument, sse, HttpError, logActivity, notFound } from '../http.js';
import { streamText, parseStructured, languageInstruction } from '../services/llm.js';
import { gatherContext, formatSources, getPageRange, getPage } from '../services/retrieval.js';
import { chatSystem, LESSON_SYSTEM, LessonSchema, LEVELS, SOLVER_SYSTEM } from '../services/prompts.js';
import { consume, requireFeature } from '../services/plans.js';

const r = Router();

r.get('/status', (_req, res) => res.json({ enabled: aiEnabled(), model: aiEnabled() ? config.model : null }));

function requireAI() {
  if (!aiEnabled()) throw new HttpError(503, 'AI is not configured on this server. Ask the administrator to set ANTHROPIC_API_KEY.', 'ai_unavailable');
}

function publicSources(sources) {
  return sources.map(({ text, ...s }) => ({ ...s, excerpt: text.slice(0, 280) }));
}

/** Concepts this student keeps failing in this module — used to adapt explanations. */
function strugglingConcepts(userId, moduleId) {
  if (!moduleId) return [];
  return db.prepare('SELECT concept FROM concept_stats WHERE user_id = ? AND module_id = ? AND (streak_wrong >= 2 OR (wrong >= 3 AND wrong > correct)) ORDER BY streak_wrong DESC LIMIT 6')
    .all(userId, moduleId).map((r) => r.concept);
}
function adaptationNote(concepts) {
  if (!concepts.length) return '';
  return `\n\nAdaptation: this student has repeatedly failed questions on: ${concepts.join(', ')}. When these come up, explain them differently than a textbook would (new analogy, smaller steps, a concrete numeric example) and start with an easier check question before harder ones.`;
}

// ------------------------------------------------------------------ conversations

r.get('/conversations', (req, res) => {
  const where = ['user_id = ?'];
  const args = [req.user.id];
  if (req.query.module_id) { where.push('module_id = ?'); args.push(Number(req.query.module_id)); }
  if (req.query.kind) { where.push('kind = ?'); args.push(String(req.query.kind)); }
  res.json({ conversations: db.prepare(`SELECT * FROM conversations WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 100`).all(...args) });
});

r.get('/conversations/:id', ah(async (req, res) => {
  const c = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!c) throw notFound('Conversation');
  const messages = db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id').all(c.id).map((m) => ({ ...m, sources: json(m.sources, []) }));
  res.json({ conversation: { ...c, context: json(c.context, {}) }, messages });
}));

r.delete('/conversations/:id', ah(async (req, res) => {
  const n = db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id).changes;
  if (!n) throw notFound('Conversation');
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ study chat (module-aware, grounded, streaming)

const ChatBody = z.object({
  message: z.string().trim().min(1).max(8000),
  conversation_id: z.number().int().optional(),
  module_id: z.number().int().optional(),
  document_id: z.number().int().optional(),
  page_no: z.number().int().optional(),
  lesson_id: z.number().int().optional(),
  kind: z.enum(['chat', 'professor']).default('chat'),
  lang: z.enum(['fr', 'en', 'ar', 'darija']).optional(),
});

r.post('/chat', ah(async (req, res) => {
  const b = validate(ChatBody, req.body);
  requireAI();
  const uid = req.user.id;
  let conv;
  if (b.conversation_id) {
    conv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(b.conversation_id, uid);
    if (!conv) throw notFound('Conversation');
  }
  const ctx = conv ? json(conv.context, {}) : {};
  const moduleId = b.module_id ?? conv?.module_id ?? null;
  if (moduleId) ownModule(uid, moduleId);
  const documentId = b.document_id ?? ctx.document_id;
  if (documentId) ownDocument(uid, documentId);
  const lessonId = b.lesson_id ?? ctx.lesson_id;
  consume(uid, 'ai_messages_per_day');

  // Lesson context: the lesson's own pages are always included.
  let extraPages = [];
  if (lessonId) {
    const l = ownLesson(uid, lessonId);
    if (l.document_id && l.page_start) extraPages = getPageRange(l.document_id, l.page_start, l.page_end || l.page_start, 30000);
  }
  if (documentId && b.page_no) {
    const p = getPage(documentId, b.page_no);
    if (p) extraPages.unshift({ ...p });
  }
  const sources = gatherContext({ question: b.message, userId: uid, moduleId, documentId, pageNo: b.page_no, extraPages });

  if (!conv) {
    const id = db.prepare('INSERT INTO conversations(user_id, module_id, kind, title, context) VALUES (?,?,?,?,?)')
      .run(uid, moduleId, b.kind, b.message.slice(0, 80), JSON.stringify({ document_id: documentId ?? null, lesson_id: lessonId ?? null })).lastInsertRowid;
    conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  }
  const history = db.prepare('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 16').all(conv.id).reverse();
  db.prepare('INSERT INTO messages(conversation_id, role, content) VALUES (?,?,?)').run(conv.id, 'user', b.message);

  const lang = b.lang || req.user.explain_lang;
  const mod = moduleId ? db.prepare('SELECT name, professor FROM modules WHERE id = ?').get(moduleId) : null;
  const system = chatSystem(languageInstruction(lang)) + adaptationNote(strugglingConcepts(uid, moduleId));
  const userTurn = `${mod ? `<module>${mod.name}</module>\n` : ''}${formatSources(sources)}\n\n<question>\n${b.message}\n</question>`;
  const messages = [...history.map((m) => ({ role: m.role, content: m.content })), { role: 'user', content: userTurn }];

  const stream = sse(req, res);
  stream.send('meta', { conversation_id: conv.id, sources: publicSources(sources) });
  try {
    const { text } = await streamText({ system, messages, feature: b.kind, userId: uid, effort: 'medium', signal: stream.signal, onText: (t) => stream.send('delta', { t }) });
    const mid = db.prepare('INSERT INTO messages(conversation_id, role, content, sources) VALUES (?,?,?,?)').run(conv.id, 'assistant', text, JSON.stringify(publicSources(sources))).lastInsertRowid;
    db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(conv.id);
    logActivity(uid, 'chat', { moduleId, ref: String(conv.id), label: conv.title });
    stream.send('done', { message_id: mid });
  } catch (e) {
    if (!stream.signal.aborted) stream.send('error', { message: e.message || 'AI request failed' });
  } finally {
    stream.end();
  }
}));

// ------------------------------------------------------------------ AI professor: interactive lesson

function lessonKey(l) { return `lesson:${l.id}:${l.page_start || 0}-${l.page_end || 0}`; }

r.get('/lessons/:id', ah(async (req, res) => {
  const l = ownLesson(req.user.id, req.params.id);
  const level = LEVELS[req.query.level] ? req.query.level : 'intermediate';
  const lang = ['fr', 'en', 'ar', 'darija'].includes(req.query.lang) ? req.query.lang : req.user.explain_lang;
  const cached = db.prepare('SELECT content, created_at FROM lesson_explanations WHERE lesson_key = ? AND level = ? AND lang = ?').get(lessonKey(l), level, lang);
  const pages = l.document_id && l.page_start ? db.prepare('SELECT page_no, text, source FROM pages WHERE document_id = ? AND page_no BETWEEN ? AND ? ORDER BY page_no').all(l.document_id, l.page_start, l.page_end || l.page_start) : [];
  const siblings = db.prepare('SELECT id, title FROM lessons WHERE chapter_id = ? ORDER BY position, id').all(l.chapter_id);
  const items = l.document_id ? db.prepare('SELECT kind, title, content, extra, page_no FROM knowledge_items WHERE document_id = ? AND page_no BETWEEN ? AND ?').all(l.document_id, l.page_start || 0, l.page_end || 0) : [];
  logActivity(req.user.id, 'lesson', { moduleId: l.module_id, ref: String(l.id), label: l.title });
  res.json({ lesson: l, level, lang, explanation: cached ? JSON.parse(cached.content) : null, generated_at: cached?.created_at || null, pages, siblings, items: items.map((i) => ({ ...i, extra: json(i.extra) })) });
}));

r.post('/lessons/:id/explain', ah(async (req, res) => {
  const b = validate(z.object({ level: z.enum(['beginner', 'intermediate', 'advanced', 'exam']).default('intermediate'), lang: z.enum(['fr', 'en', 'ar', 'darija']).optional(), regenerate: z.boolean().optional() }), req.body);
  const l = ownLesson(req.user.id, req.params.id);
  requireAI();
  const lang = b.lang || req.user.explain_lang;
  if (['advanced', 'exam'].includes(b.level)) {
    const plan = (await import('../services/plans.js')).planFor(req.user.id);
    if (plan.features.explanations !== 'advanced') throw new HttpError(402, `The ${b.level} level is part of the Pro and Premium plans.`, 'feature_locked');
  }
  if (!b.regenerate) {
    const cached = db.prepare('SELECT content FROM lesson_explanations WHERE lesson_key = ? AND level = ? AND lang = ?').get(lessonKey(l), b.level, lang);
    if (cached) return res.json({ explanation: JSON.parse(cached.content), cached: true });
  }
  consume(req.user.id, 'ai_messages_per_day');
  let pages = l.document_id && l.page_start ? getPageRange(l.document_id, l.page_start, l.page_end || l.page_start, 60000) : [];
  if (!pages.length) pages = gatherContext({ question: `${l.chapter_title} ${l.title}`, userId: req.user.id, moduleId: l.module_id }).map((s) => ({ ...s }));
  if (!pages.some((p) => p.text.trim())) throw new HttpError(422, 'This lesson has no readable text yet (the pages may need OCR). Upload a text-based PDF or configure AI OCR.');
  const docTitle = pages[0]?.title || '';
  const lessonPages = `<lesson_pages document="${docTitle.replace(/"/g, "'")}">\n${pages.map((p) => `[Page ${p.page_no}]\n${p.text}`).join('\n\n')}\n</lesson_pages>`;
  const mod = db.prepare('SELECT name FROM modules WHERE id = ?').get(l.module_id);
  const system = `${LESSON_SYSTEM}\n\n${LEVELS[b.level]}\n${languageInstruction(lang)}${adaptationNote(strugglingConcepts(req.user.id, l.module_id))}`;
  const explanation = await parseStructured({
    system,
    schema: LessonSchema,
    feature: 'professor',
    userId: req.user.id,
    effort: b.level === 'advanced' ? 'high' : 'medium',
    maxTokens: 48000,
    messages: [{ role: 'user', content: `<module>${mod?.name || ''}</module>\n<chapter>${l.chapter_title}</chapter>\n<lesson>${l.title}</lesson>\n${lessonPages}\n\nBuild the interactive lesson.` }],
  });
  // Drop page references that are not part of the lesson pages (grounding guard).
  const valid = new Set(pages.map((p) => p.page_no));
  for (const blk of explanation.blocks) blk.source_pages = (blk.source_pages || []).filter((p) => valid.has(p));
  explanation.document_id = l.document_id;
  db.prepare(`INSERT INTO lesson_explanations(lesson_key, level, lang, content) VALUES (?,?,?,?)
              ON CONFLICT(lesson_key, level, lang) DO UPDATE SET content = excluded.content, created_at = datetime('now')`).run(lessonKey(l), b.level, lang, JSON.stringify(explanation));
  res.json({ explanation, cached: false });
}));

/** Record answers to lesson check questions so weaknesses are tracked. */
r.post('/lessons/:id/check', ah(async (req, res) => {
  const l = ownLesson(req.user.id, req.params.id);
  const b = validate(z.object({ concept: z.string().min(1).max(120), correct: z.boolean() }), req.body);
  recordConcept(req.user.id, l.module_id, b.concept, b.correct);
  res.json({ ok: true });
}));

export function recordConcept(userId, moduleId, concept, correct) {
  const c = concept.trim().slice(0, 120);
  if (!c || !moduleId) return;
  db.prepare(`INSERT INTO concept_stats(user_id, module_id, concept, correct, wrong, streak_wrong) VALUES (?,?,?,?,?,?)
              ON CONFLICT(user_id, module_id, concept) DO UPDATE SET
                correct = correct + excluded.correct, wrong = wrong + excluded.wrong,
                streak_wrong = CASE WHEN excluded.correct = 1 THEN 0 ELSE streak_wrong + 1 END,
                last_seen = datetime('now')`).run(userId, moduleId, c, correct ? 1 : 0, correct ? 0 : 1, correct ? 0 : 1);
}

// ------------------------------------------------------------------ exercise solver

const solverUpload = multer({ defParamCharset: 'utf8', storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

r.post('/solve', solverUpload.single('image'), ah(async (req, res) => {
  const b = validate(z.object({
    text: z.string().max(12000).optional(),
    module_id: z.coerce.number().int().optional(),
    document_id: z.coerce.number().int().optional(),
    page_no: z.coerce.number().int().optional(),
    item_id: z.coerce.number().int().optional(),
    lang: z.enum(['fr', 'en', 'ar', 'darija']).optional(),
    detail: z.enum(['full', 'hints']).default('full'),
  }), req.body);
  requireAI();
  requireFeature(req.user.id, 'solver');
  const uid = req.user.id;
  if (b.module_id) ownModule(uid, b.module_id);

  let statement = b.text?.trim() || '';
  let moduleId = b.module_id;
  if (b.item_id) {
    const it = db.prepare('SELECT k.* FROM knowledge_items k JOIN modules m ON m.id = k.module_id WHERE k.id = ? AND m.user_id = ?').get(b.item_id, uid);
    if (!it) throw notFound('Exercise');
    statement = `${it.title}\n${it.content}` + (statement ? `\n\nStudent note: ${statement}` : '');
    moduleId = it.module_id;
  }
  const content = [];
  if (b.document_id && b.page_no) {
    const d = ownDocument(uid, b.document_id);
    moduleId = moduleId || d.module_id;
    const p = getPage(d.id, b.page_no);
    if (p?.text) statement = `[Exercise from "${d.title}", page ${b.page_no}]\n${p.text}` + (statement ? `\n\nStudent request: ${statement}` : '');
  }
  if (req.file) {
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(req.file.mimetype)) throw new HttpError(415, 'Image must be PNG, JPEG, WEBP or GIF');
    content.push({ type: 'image', source: { type: 'base64', media_type: req.file.mimetype === 'image/jpg' ? 'image/jpeg' : req.file.mimetype, data: req.file.buffer.toString('base64') } });
  }
  if (!statement && !req.file) throw new HttpError(400, 'Write the exercise, upload a photo, or pick one from a document');
  consume(uid, 'ai_messages_per_day');

  const sources = moduleId ? gatherContext({ question: statement || 'exercice', userId: uid, moduleId, limit: 6, maxChars: 30000 }) : [];
  const lang = b.lang || req.user.explain_lang;
  const mode = b.detail === 'hints'
    ? 'The student wants HINTS ONLY: give the understanding, concepts, theory and method sections, then progressive hints in the step-by-step section without revealing the final answer. In "Final answer" write that it is hidden until they try.'
    : 'Give the complete detailed solution.';
  content.push({ type: 'text', text: `${formatSources(sources)}\n\n<exercise>\n${statement || '(see the attached image)'}\n</exercise>\n\n${mode}` });

  const conv = db.prepare('INSERT INTO conversations(user_id, module_id, kind, title, context) VALUES (?,?,?,?,?)')
    .run(uid, moduleId ?? null, 'solver', (statement || 'Exercise from image').slice(0, 80), JSON.stringify({ document_id: b.document_id ?? null })).lastInsertRowid;
  db.prepare('INSERT INTO messages(conversation_id, role, content) VALUES (?,?,?)').run(conv, 'user', statement || '[image]');

  const stream = sse(req, res);
  stream.send('meta', { conversation_id: Number(conv), sources: publicSources(sources) });
  try {
    const { text } = await streamText({
      system: `${SOLVER_SYSTEM}\n\n${languageInstruction(lang)}`,
      messages: [{ role: 'user', content }],
      tools: [{ type: 'code_execution_20260521', name: 'code_execution' }],
      feature: 'solver',
      userId: uid,
      effort: 'high',
      signal: stream.signal,
      onText: (t) => stream.send('delta', { t }),
      onEvent: (ev) => stream.send('tool', ev),
    });
    db.prepare('INSERT INTO messages(conversation_id, role, content, sources) VALUES (?,?,?,?)').run(conv, 'assistant', text, JSON.stringify(publicSources(sources)));
    logActivity(uid, 'solve', { moduleId, ref: String(conv), label: (statement || 'image').slice(0, 60) });
    stream.send('done', {});
  } catch (e) {
    if (!stream.signal.aborted) stream.send('error', { message: e.message || 'AI request failed' });
  } finally {
    stream.end();
  }
}));

export default r;

import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { aiEnabled } from '../config.js';
import { ah, validate, ownModule, ownChapter, HttpError, notFound, logActivity } from '../http.js';
import { schedule } from '../services/srs.js';
import { parseStructured, languageInstruction } from '../services/llm.js';
import { getPageRange, formatSources } from '../services/retrieval.js';
import { GROUNDING_RULES } from '../services/prompts.js';
import { consume, requireFeature } from '../services/plans.js';

const r = Router();
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

r.get('/decks', (req, res) => {
  const rows = db.prepare(`SELECT m.id AS module_id, m.name, m.color, COUNT(f.id) AS total,
                                  SUM(f.due_at <= ?) AS due, SUM(f.reps = 0) AS new, SUM(f.interval_days >= 21) AS mature
                           FROM modules m LEFT JOIN flashcards f ON f.module_id = m.id AND f.user_id = m.user_id
                           WHERE m.user_id = ? GROUP BY m.id ORDER BY due DESC, m.name`).all(now(), req.user.id);
  res.json({ decks: rows });
});

r.get('/', ah(async (req, res) => {
  const where = ['user_id = ?'];
  const args = [req.user.id];
  if (req.query.module_id) { where.push('module_id = ?'); args.push(Number(req.query.module_id)); }
  if (req.query.due === '1') { where.push('due_at <= ?'); args.push(now()); }
  if (req.query.kind) { where.push('kind = ?'); args.push(String(req.query.kind)); }
  const limit = Math.min(500, Number(req.query.limit) || 200);
  res.json({ cards: db.prepare(`SELECT * FROM flashcards WHERE ${where.join(' AND ')} ORDER BY due_at LIMIT ?`).all(...args, limit) });
}));

r.post('/', ah(async (req, res) => {
  const b = validate(z.object({ module_id: z.number().int(), front: z.string().trim().min(1).max(300), back: z.string().trim().min(1).max(3000), kind: z.string().max(20).default('custom') }), req.body);
  ownModule(req.user.id, b.module_id);
  const info = db.prepare('INSERT OR IGNORE INTO flashcards(user_id, module_id, kind, front, back) VALUES (?,?,?,?,?)').run(req.user.id, b.module_id, b.kind, b.front, b.back);
  if (!info.changes) throw new HttpError(409, 'A card with this front already exists in the module');
  res.status(201).json({ card: db.prepare('SELECT * FROM flashcards WHERE id = ?').get(info.lastInsertRowid) });
}));

r.patch('/:id', ah(async (req, res) => {
  const b = validate(z.object({ front: z.string().trim().min(1).max(300).optional(), back: z.string().trim().min(1).max(3000).optional() }), req.body);
  const keys = Object.keys(b);
  const n = keys.length ? db.prepare(`UPDATE flashcards SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ? AND user_id = ?`).run(...keys.map((k) => b[k]), req.params.id, req.user.id).changes : 1;
  if (!n) throw notFound('Card');
  res.json({ ok: true });
}));

r.delete('/:id', ah(async (req, res) => {
  const n = db.prepare('DELETE FROM flashcards WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id).changes;
  if (!n) throw notFound('Card');
  res.json({ ok: true });
}));

r.post('/:id/review', ah(async (req, res) => {
  const { grade } = validate(z.object({ grade: z.number().int().min(0).max(3) }), req.body);
  const card = db.prepare('SELECT * FROM flashcards WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!card) throw notFound('Card');
  const next = schedule(card, grade);
  db.prepare('UPDATE flashcards SET ease = ?, interval_days = ?, reps = ?, lapses = ?, due_at = ? WHERE id = ?').run(next.ease, next.interval_days, next.reps, next.lapses, next.due_at, card.id);
  db.prepare('INSERT INTO flashcard_reviews(card_id, user_id, grade) VALUES (?,?,?)').run(card.id, req.user.id, grade);
  if (grade === 0 || grade >= 2) {
    // Feed the weakness tracker with the card's topic.
    const { recordConcept } = await import('./ai.js');
    recordConcept(req.user.id, card.module_id, card.front.slice(0, 80), grade >= 2);
  }
  res.json({ card: { ...card, ...next } });
}));

r.get('/stats', (req, res) => {
  const uid = req.user.id;
  const totals = db.prepare('SELECT COUNT(*) total, SUM(reps > 0) learned, SUM(interval_days >= 21) mature, SUM(due_at <= ?) due FROM flashcards WHERE user_id = ?').get(now(), uid);
  const days = db.prepare(`SELECT date(reviewed_at) day, COUNT(*) n, SUM(grade >= 2) good FROM flashcard_reviews WHERE user_id = ? AND reviewed_at >= date('now', '-13 days') GROUP BY day ORDER BY day`).all(uid);
  const upcoming = db.prepare(`SELECT date(due_at) day, COUNT(*) n FROM flashcards WHERE user_id = ? AND due_at > ? AND due_at < date('now', '+8 days') GROUP BY day ORDER BY day`).all(uid, now());
  res.json({ totals, days, upcoming });
});

// AI: generate question/answer cards from a chapter's pages (grounded).
const CardsSchema = z.object({ cards: z.array(z.object({ front: z.string(), back: z.string(), kind: z.enum(['definition', 'formula', 'concept', 'question', 'term']), page: z.number().int() })) });

r.post('/generate', ah(async (req, res) => {
  const b = validate(z.object({ chapter_id: z.number().int(), count: z.number().int().min(3).max(40).default(15), lang: z.enum(['fr', 'en', 'ar', 'darija']).optional() }), req.body);
  const ch = ownChapter(req.user.id, b.chapter_id);
  if (!aiEnabled()) throw new HttpError(503, 'AI flashcard generation needs ANTHROPIC_API_KEY. Cards from extracted definitions are created automatically.', 'ai_unavailable');
  requireFeature(req.user.id, 'flashcards');
  consume(req.user.id, 'ai_messages_per_day');
  if (!ch.document_id || !ch.page_start) throw new HttpError(422, 'This chapter is not linked to document pages');
  const pages = getPageRange(ch.document_id, ch.page_start, ch.page_end, 80000);
  const sources = pages.map((p, i) => ({ id: `S${i + 1}`, ...p }));
  const out = await parseStructured({
    system: `You create study flashcards from university course pages.\n${GROUNDING_RULES}\nFront: a short question or term. Back: a precise, compact answer from the pages (formulas in LaTeX $...$). One idea per card. Cover definitions, formulas, key concepts, terminology and likely exam questions.\n${languageInstruction(b.lang || req.user.explain_lang)}`,
    schema: CardsSchema,
    feature: 'flashcards',
    userId: req.user.id,
    effort: 'low',
    maxTokens: 16000,
    messages: [{ role: 'user', content: `${formatSources(sources)}\n\nCreate ${b.count} flashcards for the chapter "${ch.title}".` }],
  });
  const valid = new Set(pages.map((p) => p.page_no));
  const ins = db.prepare('INSERT OR IGNORE INTO flashcards(user_id, module_id, document_id, kind, front, back, page_no) VALUES (?,?,?,?,?,?,?)');
  let created = 0;
  db.transaction(() => { for (const c of out.cards) created += ins.run(req.user.id, ch.module_id, ch.document_id, c.kind, c.front.slice(0, 300), c.back.slice(0, 3000), valid.has(c.page) ? c.page : null).changes; })();
  logActivity(req.user.id, 'flashcards_generated', { moduleId: ch.module_id, ref: String(ch.id), label: ch.title });
  res.status(201).json({ created });
}));

export default r;

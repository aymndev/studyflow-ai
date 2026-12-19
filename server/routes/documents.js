import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { db } from '../db.js';
import { ah, validate, ownDocument, ownModule, HttpError, logActivity, audit } from '../http.js';
import { uploadsDir, renderPage, storedPath, isPdf, isImage } from '../services/pdf.js';
import { enqueue } from '../services/jobs.js';
import { consume, planFor } from '../services/plans.js';
import { searchPages } from '../services/retrieval.js';

const r = Router();
const ALLOWED = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/markdown']);

const upload = multer({
  // Browsers send file names as UTF-8; multer's latin1 default would garble "Série 1.pdf".
  defParamCharset: 'utf8',
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '')}`),
  }),
  limits: { fileSize: 150 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => cb(ALLOWED.has(file.mimetype) ? null : new HttpError(415, `File type not supported: ${file.mimetype}. Upload PDF, image or text files.`), ALLOWED.has(file.mimetype)),
});

export function guessKind(name) {
  const n = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/(examen|exam|controle|rattrapage|cc\b|partiel|ds\b)/.test(n)) return 'exam';
  if (/(^|[^a-z])(tp|lab|practical)([^a-z]|$)/.test(n)) return 'tp';
  if (/(^|[^a-z])(td|series?|exercices?|exercises?|exo)([^a-z]|$)/.test(n)) return 'td';
  if (/(memo|notes?|resume|fiche)/.test(n)) return 'notes';
  return 'course';
}

/** Create the document row for a file already on disk and queue processing. */
export function registerDocument({ userId, moduleId, file, title, kind }) {
  const buf = fs.readFileSync(file.path);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const dup = db.prepare('SELECT id FROM documents WHERE user_id = ? AND module_id IS ? AND sha256 = ?').get(userId, moduleId, hash);
  if (dup) { fs.unlinkSync(file.path); return { id: dup.id, duplicate: true }; }
  const id = db.prepare(`INSERT INTO documents(user_id, module_id, title, filename, stored_name, mime, size, sha256, kind)
                         VALUES (?,?,?,?,?,?,?,?,?)`).run(userId, moduleId, title, file.originalname, path.basename(file.path), file.mimetype, file.size, hash, kind).lastInsertRowid;
  enqueue('process_document', { documentId: Number(id) });
  return { id: Number(id), duplicate: false };
}

r.post('/upload', upload.array('files', 10), ah(async (req, res) => {
  const files = req.files || [];
  try {
    if (!files.length) throw new HttpError(400, 'No file received');
    const moduleId = req.body.module_id ? Number(req.body.module_id) : null;
    if (moduleId) ownModule(req.user.id, moduleId);
    const plan = planFor(req.user.id);
    for (const f of files) {
      if (f.size > (plan.limits.max_file_mb || 20) * 1024 * 1024) throw new HttpError(413, `"${f.originalname}" exceeds your plan's ${plan.limits.max_file_mb} MB limit`);
    }
    const created = [];
    for (const f of files) {
      consume(req.user.id, 'uploads_per_month');
      const title = (files.length === 1 && req.body.title) ? String(req.body.title).slice(0, 200) : f.originalname.replace(/\.[a-z0-9]+$/i, '');
      const kind = ['course', 'td', 'tp', 'exam', 'notes', 'other'].includes(req.body.kind) ? req.body.kind : guessKind(f.originalname);
      const out = registerDocument({ userId: req.user.id, moduleId, file: f, title, kind });
      created.push(out);
      if (!out.duplicate) logActivity(req.user.id, 'upload', { moduleId, ref: String(out.id), label: title });
    }
    res.status(201).json({ documents: created.map((c) => ({ ...db.prepare('SELECT id, title, status, kind FROM documents WHERE id = ?').get(c.id), duplicate: c.duplicate })) });
  } catch (e) {
    for (const f of files) if (fs.existsSync(f.path) && !db.prepare('SELECT 1 FROM documents WHERE stored_name = ?').get(path.basename(f.path))) fs.unlinkSync(f.path);
    throw e;
  }
}));

r.get('/', (req, res) => {
  const where = ['d.user_id = ?'];
  const args = [req.user.id];
  if (req.query.module_id) { where.push('d.module_id = ?'); args.push(Number(req.query.module_id)); }
  if (req.query.kind) { where.push('d.kind = ?'); args.push(String(req.query.kind)); }
  const docs = db.prepare(`SELECT d.id, d.title, d.filename, d.kind, d.pages, d.status, d.progress, d.error, d.module_id, d.structured_by, d.pending_ocr_pages, d.created_at,
                                  m.name AS module_name, m.color AS module_color
                           FROM documents d LEFT JOIN modules m ON m.id = d.module_id WHERE ${where.join(' AND ')} ORDER BY d.created_at DESC`).all(...args);
  res.json({ documents: docs });
});

r.get('/search', ah(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ results: [] });
  const hits = searchPages(q, { typing: true, userId: req.user.id, moduleId: req.query.module_id ? Number(req.query.module_id) : undefined }, 30);
  const notes = db.prepare(`SELECT id, kind, title, content, module_id, document_id, page_no FROM notes WHERE user_id = ? AND (title LIKE ? OR content LIKE ?) ORDER BY updated_at DESC LIMIT 15`)
    .all(req.user.id, `%${q}%`, `%${q}%`);
  res.json({ results: hits.map(({ text, ...h }) => h), notes });
}));

r.get('/:id', ah(async (req, res) => {
  const d = ownDocument(req.user.id, req.params.id);
  const chapters = db.prepare('SELECT * FROM chapters WHERE document_id = ? ORDER BY position').all(d.id);
  const lessons = db.prepare('SELECT l.* FROM lessons l JOIN chapters c ON c.id = l.chapter_id WHERE c.document_id = ? ORDER BY l.position').all(d.id);
  const items = db.prepare('SELECT id, kind, title, page_no FROM knowledge_items WHERE document_id = ? ORDER BY page_no').all(d.id);
  const { stored_name, sha256, ...pub } = d;
  logActivity(req.user.id, 'document', { moduleId: d.module_id, ref: String(d.id), label: d.title });
  res.json({ document: pub, chapters: chapters.map((c) => ({ ...c, lessons: lessons.filter((l) => l.chapter_id === c.id) })), items });
}));

r.get('/:id/pages', ah(async (req, res) => {
  const d = ownDocument(req.user.id, req.params.id);
  const from = Math.max(1, Number(req.query.from) || 1);
  const to = Math.min(d.pages || 1, Number(req.query.to) || d.pages || 1);
  res.json({ pages: db.prepare('SELECT page_no, text, source FROM pages WHERE document_id = ? AND page_no BETWEEN ? AND ? ORDER BY page_no').all(d.id, from, to) });
}));

r.get('/:id/page/:n.png', ah(async (req, res) => {
  const d = ownDocument(req.user.id, req.params.id);
  const n = Number(req.params.n);
  if (isImage(d.mime)) return res.type(d.mime).sendFile(storedPath(d));
  if (!isPdf(d.mime)) throw new HttpError(415, 'No page image for this file type');
  if (!(n >= 1 && n <= d.pages)) throw new HttpError(404, 'Page out of range');
  const dpi = req.query.hd ? 160 : 110;
  const file = await renderPage(storedPath(d), d.id, n, dpi);
  res.set('Cache-Control', 'private, max-age=604800');
  res.sendFile(file);
}));

r.get('/:id/file', ah(async (req, res) => {
  const d = ownDocument(req.user.id, req.params.id);
  res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(d.filename)}`);
  res.type(d.mime).sendFile(storedPath(d));
}));

r.patch('/:id', ah(async (req, res) => {
  const d = ownDocument(req.user.id, req.params.id);
  const b = validate(z.object({ title: z.string().trim().min(1).max(200).optional(), kind: z.enum(['course', 'td', 'tp', 'exam', 'notes', 'other']).optional(), module_id: z.number().int().optional() }), req.body);
  if (b.module_id) ownModule(req.user.id, b.module_id);
  const keys = Object.keys(b);
  if (keys.length) db.prepare(`UPDATE documents SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => b[k]), d.id);
  if (b.module_id && b.module_id !== d.module_id) enqueue('process_document', { documentId: d.id });
  res.json({ ok: true });
}));

r.post('/:id/reprocess', ah(async (req, res) => {
  const d = ownDocument(req.user.id, req.params.id);
  db.prepare("UPDATE documents SET status = 'queued', progress = 0, error = NULL WHERE id = ?").run(d.id);
  enqueue('process_document', { documentId: d.id, forceRules: req.body?.engine === 'rules' });
  res.json({ ok: true });
}));

r.delete('/:id', ah(async (req, res) => {
  const d = ownDocument(req.user.id, req.params.id);
  db.prepare('DELETE FROM pages_fts WHERE document_id = ?').run(d.id);
  db.prepare('DELETE FROM documents WHERE id = ?').run(d.id);
  try { fs.unlinkSync(storedPath(d)); } catch { /* already gone */ }
  fs.rmSync(path.join(uploadsDir, '..', 'cache', String(d.id)), { recursive: true, force: true });
  audit(req, 'document.delete', `document:${d.id}`, { title: d.title });
  res.json({ ok: true });
}));

export default r;

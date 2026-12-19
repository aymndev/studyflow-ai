// Document-grounded retrieval over SQLite FTS5 (BM25), with page-level references.
import { db } from '../db.js';

const STOP = new Set(`le la les un une des de du d l et ou en est sont dans par pour sur avec au aux ce ces cette qui que quoi quel quelle quels quelles comment pourquoi ne pas plus se sa son ses leur leurs il elle ils elles on nous vous je tu me te moi toi mon ma mes y a été être avoir fait faire peut entre comme donc mais car si tout tous toute toutes très
the a an of to in on for with and or is are was were be been by as at from that this these those it its what which who how why do does did can could should would will your my me i you we they explain give show tell about please page chapter
شرح ما هو هي في من على الى إلى عن هذا هذه ذلك التي الذي
chno chnou kifach wach f dial had hadi`.split(/\s+/));

function normalize(s) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Build a safe FTS5 MATCH expression from free text. typing: the last word may be unfinished, so short ones match as a prefix too. */
export function buildFtsQuery(q, { typing = false } = {}) {
  const terms = normalize(q)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP.has(t))
    .slice(0, 24);
  const uniq = [...new Set(terms)];
  if (!uniq.length) return null;
  const last = typing && !/\s$/.test(q) ? terms.at(-1) : null;
  return uniq.map((t) => (t.length >= 4 || t === last ? `"${t}"*` : `"${t}"`)).join(' OR ');
}

/** Detect explicit references like "page 12", "p. 7", "diapo 3". */
export function parsePageRef(q) {
  const m = q.match(/\b(?:page|p\.?|pg|diapo|slide|صفحة)\s*(\d{1,4})\b/i);
  return m ? Number(m[1]) : null;
}

/**
 * Search pages. scope: { userId, moduleId?, documentId?, typing? }.
 * Returns [{ document_id, page_no, title, snippet, text, score }].
 */
export function searchPages(q, scope, limit = 8) {
  const fts = buildFtsQuery(q, { typing: scope.typing });
  if (!fts) return [];
  const where = ['pages_fts MATCH ?', 'user_id = ?'];
  const args = [fts, scope.userId];
  if (scope.moduleId) { where.push('module_id = ?'); args.push(scope.moduleId); }
  if (scope.documentId) { where.push('document_id = ?'); args.push(scope.documentId); }
  const rows = db.prepare(`
    SELECT document_id, page_no, title, text,
           snippet(pages_fts, 0, char(57344), char(57345), ' … ', 18) AS snippet,
           bm25(pages_fts) AS score
    FROM pages_fts WHERE ${where.join(' AND ')}
    ORDER BY score LIMIT ?`).all(...args, limit);
  return rows.map((r) => ({ ...r, document_id: Number(r.document_id), page_no: Number(r.page_no) }));
}

export function getPage(documentId, pageNo) {
  return db.prepare(`SELECT p.document_id, p.page_no, p.text, d.title FROM pages p JOIN documents d ON d.id = p.document_id
                     WHERE p.document_id = ? AND p.page_no = ?`).get(documentId, pageNo);
}

export function getPageRange(documentId, from, to, maxChars = 120000) {
  const rows = db.prepare(`SELECT p.page_no, p.text, d.title FROM pages p JOIN documents d ON d.id = p.document_id
                           WHERE p.document_id = ? AND p.page_no BETWEEN ? AND ? ORDER BY p.page_no`).all(documentId, from, to);
  const out = [];
  let used = 0;
  for (const r of rows) {
    if (used + r.text.length > maxChars) break;
    used += r.text.length;
    out.push({ document_id: documentId, page_no: r.page_no, title: r.title, text: r.text });
  }
  return out;
}

/**
 * Assemble grounded context for a question.
 * Explicit page references win; otherwise BM25 top pages plus their neighbours.
 */
export function gatherContext({ question, userId, moduleId, documentId, pageNo, extraPages = [], limit = 8, maxChars = 60000 }) {
  const picked = new Map();
  const add = (p) => {
    if (!p || !p.text?.trim()) return;
    const key = `${p.document_id}:${p.page_no}`;
    if (!picked.has(key)) picked.set(key, { document_id: p.document_id, page_no: p.page_no, title: p.title, text: p.text });
  };
  for (const p of extraPages) add(p);
  const ref = parsePageRef(question);
  const targetDoc = documentId;
  if (targetDoc && (ref || pageNo)) {
    const n = ref || pageNo;
    for (const k of [n, n - 1, n + 1]) add(getPage(targetDoc, k));
  }
  for (const hit of searchPages(question, { userId, moduleId, documentId: ref && targetDoc ? targetDoc : undefined }, limit)) {
    add(getPage(hit.document_id, hit.page_no));
  }
  const sources = [];
  let used = 0;
  for (const p of picked.values()) {
    const text = p.text.length > 6000 ? p.text.slice(0, 6000) + ' …' : p.text;
    if (used + text.length > maxChars) break;
    used += text.length;
    sources.push({ id: `S${sources.length + 1}`, ...p, text });
  }
  return sources;
}

export function formatSources(sources) {
  if (!sources.length) return '<sources>\n(no matching passages were found in the student\'s uploaded materials)\n</sources>';
  return '<sources>\n' + sources.map((s) =>
    `<source id="${s.id}" document="${escapeAttr(s.title)}" page="${s.page_no}">\n${s.text}\n</source>`).join('\n') + '\n</sources>';
}
function escapeAttr(s) { return String(s).replace(/"/g, "'"); }

/** Index (or re-index) all pages of a document. */
export function indexDocument(docId) {
  const doc = db.prepare('SELECT id, title, module_id, user_id FROM documents WHERE id = ?').get(docId);
  if (!doc) return;
  const pages = db.prepare('SELECT page_no, text FROM pages WHERE document_id = ?').all(docId);
  const del = db.prepare('DELETE FROM pages_fts WHERE document_id = ?');
  const ins = db.prepare('INSERT INTO pages_fts(text, title, document_id, page_no, module_id, user_id) VALUES (?,?,?,?,?,?)');
  db.transaction(() => {
    del.run(docId);
    for (const p of pages) if (p.text.trim()) ins.run(p.text, doc.title, doc.id, p.page_no, doc.module_id, doc.user_id);
  })();
}
// Accent folding ("pretraitement" matches "prétraitement") is done by the FTS5 tokenizer (remove_diacritics 2).

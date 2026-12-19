// Turns extracted pages into chapters, lessons and knowledge items.
// Two engines: a rule-based one (always available) and an AI one (grounded, page-verified).
import { z } from 'zod';
import { db, tx } from '../db.js';
import { parseStructured } from './llm.js';

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// ---------------------------------------------------------------- rule-based

function meaningfulLines(text) {
  return text.split('\n').map((l) => l.replace(/^[\s•➢▪►■\-–*]+/, '').trim()).filter((l) => /\p{L}{2,}/u.test(l) && l.length <= 140);
}

/** Lines that repeat on many pages (footers, author names, program codes). */
function boilerplate(pages) {
  const counts = new Map();
  for (const p of pages) for (const l of new Set(meaningfulLines(p).slice(0, 6).map(norm))) counts.set(l, (counts.get(l) || 0) + 1);
  const threshold = Math.max(3, pages.length * 0.35);
  // A slide header repeated on a long run is a section title, not boilerplate: only drop very short or very frequent lines.
  return new Set([...counts].filter(([l, c]) => c >= threshold && (l.length < 18 || c >= pages.length * 0.7)).map(([l]) => l));
}

const CHAPTER_RE = /^(chapitre|chapter|partie|part|séance|seance|lesson|le[cç]on)\s+([0-9]+|[ivx]{1,5})\b\s*[:.\-–]?\s*(.*)$/i;

export function ruleBasedStructure(pages, docTitle) {
  const bp = boilerplate(pages);
  const headers = pages.map((text) => {
    const lines = meaningfulLines(text).filter((l) => !bp.has(norm(l)));
    return { first: lines[0] || '', second: lines[1] || '', lines };
  });

  // Chapters: pages that open with "Chapitre N : title" (title may be on the next line).
  const chapterStarts = [];
  headers.forEach((h, i) => {
    for (const [idx, line] of h.lines.slice(0, 3).entries()) {
      const m = line.match(CHAPTER_RE);
      if (m) {
        let title = m[3]?.trim() || h.lines[idx + 1] || '';
        title = `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${title ? ' : ' + title : ''}`;
        // Skip "plan" slides listing many chapters.
        const many = h.lines.filter((l) => CHAPTER_RE.test(l)).length;
        if (many <= 1 && !/^plan\b/i.test(h.first)) chapterStarts.push({ page: i + 1, title });
        break;
      }
    }
  });
  const dedup = chapterStarts.filter((c, i) => i === 0 || norm(c.title) !== norm(chapterStarts[i - 1].title));
  let chapters = dedup.length
    ? dedup.map((c, i) => ({ title: c.title, page_start: i === 0 ? 1 : c.page, page_end: (dedup[i + 1]?.page || pages.length + 1) - 1 }))
    : [{ title: docTitle, page_start: 1, page_end: pages.length }];
  chapters = chapters.filter((c) => c.page_end >= c.page_start);

  // Lessons: runs of pages sharing the same slide header.
  for (const ch of chapters) {
    const runs = [];
    for (let p = ch.page_start; p <= ch.page_end; p++) {
      const h = headers[p - 1];
      const key = norm(h.first);
      const last = runs[runs.length - 1];
      if (!key) { if (last) last.page_end = p; continue; }
      if (last && norm(last.title) === key) last.page_end = p;
      else runs.push({ title: h.first, page_start: p, page_end: p });
    }
    // Merge one-page runs into the previous lesson so the outline stays readable.
    const merged = [];
    for (const r of runs) {
      const prev = merged[merged.length - 1];
      if (prev && r.page_end - r.page_start === 0 && merged.length >= 1 && !/exercice|exemple|exercise|example/i.test(r.title)) prev.page_end = r.page_end;
      else if (prev && norm(prev.title) === norm(r.title)) prev.page_end = r.page_end;
      else merged.push({ ...r });
    }
    while (merged.length > 14) {
      // Join the two smallest neighbours.
      let best = 0, bestSize = Infinity;
      for (let i = 0; i < merged.length - 1; i++) {
        const size = merged[i + 1].page_end - merged[i].page_start;
        if (size < bestSize) { bestSize = size; best = i; }
      }
      merged[best].page_end = merged[best + 1].page_end;
      merged.splice(best + 1, 1);
    }
    ch.lessons = merged.length ? merged : [{ title: ch.title, page_start: ch.page_start, page_end: ch.page_end }];
  }

  // Knowledge items: explicit "Définition" blocks, and "Exercice" blocks. Precision over recall:
  // a wrong card is worse than a missing one (the AI engine finds the rest when enabled).
  const items = [];
  pages.forEach((text, i) => {
    if (TOC_RE.test(headers[i].first || '')) return;
    for (const d of findDefinitions(text)) {
      const header = headers[i].first && !/d[ée]finition/i.test(headers[i].first) ? headers[i].first : null;
      const title = d.term || header || d.body.split(/[.:;]/)[0].split(/\s+/).slice(0, 8).join(' ');
      items.push({ kind: 'definition', title: title.slice(0, 120), content: d.body, page_no: i + 1, verified: 1 });
    }
    const ex = text.match(/^[ \t]*(exercice|exercise)[ \t]*([0-9]+)?[ \t]*[:.\-–]?\s*([\s\S]{20,900})/im);
    if (ex) items.push({ kind: 'exercise', title: `${ex[1]} ${ex[2] || ''}`.trim(), content: ex[3].replace(/\n{2,}/g, '\n').trim(), page_no: i + 1, verified: 1 });
  });
  return { chapters, items, summary: null };
}

const TOC_RE = /^\s*(plan|sommaire|outline|table des mati[eè]res|contents?)\b/i;
const DEF_RE = /\bd[ée]finitions?\b(?:[ \t]+(?:of the[ \t]|of an?[ \t]|of[ \t]|du|de la|de l['’]|des|de|d['’])[ \t]*([^\n:]{2,60}?))?[ \t]*(?::|\n|[-–][ \t])\s*([\s\S]{20,700}?)(?:\n[ \t]*\n|$)/gi;
const LEADING_NOISE = /^(?:\s*(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{1,3}|[•▪●◦\-–*]))+\s*/;

/** "Définition [du TERME] : texte" and "Definition [of TERM]: text" blocks. Rejects fragments, tables of contents and slide footers. */
export function findDefinitions(text) {
  const out = [];
  let m;
  DEF_RE.lastIndex = 0;
  while ((m = DEF_RE.exec(text))) {
    let term = (m[1] || '').replace(/\s+/g, ' ').trim();
    let body = m[2].replace(LEADING_NOISE, '').replace(/\s+/g, ' ').trim();
    // A body that is cut mid-sentence: keep up to the last full stop when there is one.
    if (body.length > 160 && !/[.!?»)]$/.test(body)) {
      const stop = [...body.matchAll(/[.!?](?=\s|$)/g)].at(-1)?.index ?? -1; // not the dots inside "f.id"
      if (stop > 60) body = body.slice(0, stop + 1);
    }
    // A complete sentence followed by a few loose words: the start of a table or figure, not the definition.
    const loose = body.match(/^(.{40,}[.!?])\s+([^.!?»)]{1,60})$/);
    if (loose && loose[2].split(/\s+/).length <= 6) body = loose[1];
    term = term.replace(/[\s,.;:•-]+$/, '').replace(/\s+selon$/i, '');
    if (/\d+\s+[A-ZÉ]/.test(term) || /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(term) || /\b(selon|par|pour|de|du|des|et|of|by|for|and|the)$/i.test(term)) term = '';
    // No explicit term: take the subject of "X est / sont / désigne …" or "X is / are / refers to …" when the sentence has one.
    if (!term) {
      const subj = body.match(/^(?:(?:le|la|les|un|une|an?|the)\s+|l['’])?([^.,;:•]{2,70}?)\s+(?:est|sont|désigne|designe|consiste|signifie|représente|represente|correspond|is|are|means|refers to|denotes|describes|consists of)\b/i);
      if (subj && subj[1].split(/\s+/).length <= 8) term = subj[1].trim();
    }
    const words = body.split(/\s+/).filter((w) => /[a-zA-Zà-ÿ]{2,}/.test(w));
    const letters = (body.match(/[a-zA-Zà-ÿ]/g) || []).length;
    if (!/^[A-ZÀ-ÝÉ«"“]/.test(body) && !/^(un|une|le|la|les|l['’]|c['’]est|ensemble|processus|on appelle|an?|the|set of|process)\b/i.test(body)) continue;
    if (words.length < 6 || letters / body.length < 0.6) continue;
    if (/\d{1,2}\/\d{1,2}\/\d{2,4}/.test(body.slice(0, 40)) && words.length < 12) continue;
    out.push({ term, body });
  }
  return out;
}

// ---------------------------------------------------------------- AI engine

const PageRef = z.number().int().describe('1-based page number in the document where this appears');
const AIStructureSchema = z.object({
  summary: z.string().describe('3-5 sentence overview of what the document covers, in the document language'),
  chapters: z.array(z.object({
    title: z.string(),
    page_start: PageRef,
    page_end: PageRef,
    summary: z.string(),
    lessons: z.array(z.object({ title: z.string(), page_start: PageRef, page_end: PageRef, summary: z.string() })),
  })),
  definitions: z.array(z.object({ term: z.string(), definition: z.string().describe('quoted or very closely paraphrased from the page'), page: PageRef })),
  formulas: z.array(z.object({
    name: z.string(),
    latex: z.string().describe('the formula in LaTeX, exactly as in the document'),
    variables: z.array(z.object({ symbol: z.string(), meaning: z.string() })),
    explanation: z.string(),
    page: PageRef,
  })),
  concepts: z.array(z.object({ name: z.string(), explanation: z.string(), page: PageRef })),
  examples: z.array(z.object({ title: z.string(), content: z.string(), page: PageRef })),
  exercises: z.array(z.object({ title: z.string(), statement: z.string().describe('the exercise statement as written'), page: PageRef })),
});

const STRUCTURE_SYSTEM = `You organize university course documents into a structured course.
Rules you must follow:
- Use ONLY the text inside <document>. Never add knowledge, definitions, formulas, examples or exercises that are not in it.
- Every page number must be the [Page N] marker where the item actually appears.
- Definitions, formulas and exercise statements must be quoted or very closely paraphrased from the page, in the document's original language.
- Chapters must cover the document in order without overlapping; lessons subdivide a chapter (2-12 lessons per chapter, by topic, not one per slide).
- Ignore title slides, "plan"/outline slides and repeated headers/footers when building lessons.
- If the document has no formulas, examples or exercises, return empty arrays for them.`;

export async function aiStructure(pages, docTitle, userId) {
  const total = pages.length;
  const CHUNK = 140;
  const parts = [];
  for (let start = 0; start < total; start += CHUNK) {
    const slice = pages.slice(start, start + CHUNK);
    const body = slice.map((t, i) => `[Page ${start + i + 1}]\n${t || '(empty page)'}`).join('\n\n');
    const result = await parseStructured({
      system: STRUCTURE_SYSTEM,
      schema: AIStructureSchema,
      feature: 'structure',
      userId,
      effort: 'medium',
      maxTokens: 48000,
      messages: [{ role: 'user', content: `<document title="${docTitle.replace(/"/g, "'")}" pages="${start + 1}-${start + slice.length}" total_pages="${total}">\n${body}\n</document>\n\nBuild the structured course for these pages.` }],
    });
    parts.push(result);
  }
  return mergeAndVerify(parts, pages, docTitle);
}

/** Check each extracted item against its cited page (±1). Fix off-by-one pages; drop items not found anywhere near. */
export function verifyOnPage(snippet, pageNo, pages) {
  const words = norm(snippet).split(' ').filter((w) => w.length >= 4);
  if (!words.length) return { ok: true, page: pageNo };
  const keyWords = [...new Set(words)].slice(0, 12);
  const scoreAt = (p) => {
    if (p < 1 || p > pages.length) return 0;
    const hay = norm(pages[p - 1]);
    return keyWords.filter((w) => hay.includes(w)).length / keyWords.length;
  };
  const candidates = [pageNo, pageNo - 1, pageNo + 1].map((p) => ({ p, s: scoreAt(p) })).sort((a, b) => b.s - a.s);
  const best = candidates[0];
  return { ok: best.s >= 0.5, page: best.s > 0 ? best.p : pageNo, score: best.s };
}

function clampRange(a, b, n) {
  const s = Math.min(Math.max(1, a | 0), n);
  const e = Math.min(Math.max(s, b | 0), n);
  return [s, e];
}

function mergeAndVerify(parts, pages, docTitle) {
  const n = pages.length;
  const chapters = [];
  const items = [];
  let dropped = 0;
  const pushItem = (kind, title, content, page, extra, checkText) => {
    const v = verifyOnPage(checkText, page, pages);
    if (!v.ok) { dropped++; return; }
    items.push({ kind, title, content, page_no: v.page, extra: extra ? JSON.stringify(extra) : null, verified: 1 });
  };
  for (const r of parts) {
    for (const ch of r.chapters) {
      const [s, e] = clampRange(ch.page_start, ch.page_end, n);
      const lessons = (ch.lessons || []).map((l) => {
        const [ls, le] = clampRange(l.page_start, l.page_end, n);
        return { title: l.title, page_start: Math.max(ls, s), page_end: Math.min(Math.max(le, ls), e), summary: l.summary };
      });
      chapters.push({ title: ch.title, page_start: s, page_end: e, summary: ch.summary, lessons: lessons.length ? lessons : [{ title: ch.title, page_start: s, page_end: e, summary: ch.summary }] });
    }
    for (const d of r.definitions) pushItem('definition', d.term, d.definition, d.page, null, `${d.term} ${d.definition}`);
    for (const f of r.formulas) pushItem('formula', f.name, f.latex, f.page, { variables: f.variables, explanation: f.explanation }, `${f.name} ${f.explanation}`);
    for (const c of r.concepts) pushItem('concept', c.name, c.explanation, c.page, null, c.name);
    for (const x of r.examples) pushItem('example', x.title, x.content, x.page, null, x.content);
    for (const x of r.exercises) pushItem('exercise', x.title, x.statement, x.page, null, x.statement);
  }
  chapters.sort((a, b) => a.page_start - b.page_start);
  return { chapters: chapters.length ? chapters : [{ title: docTitle, page_start: 1, page_end: n, lessons: [{ title: docTitle, page_start: 1, page_end: n }] }], items, summary: parts.map((p) => p.summary).join(' '), dropped };
}

// ---------------------------------------------------------------- persistence

export function saveStructure(doc, structure) {
  tx(() => {
    db.prepare('DELETE FROM chapters WHERE document_id = ?').run(doc.id);
    db.prepare('DELETE FROM knowledge_items WHERE document_id = ?').run(doc.id);
    const base = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM chapters WHERE module_id = ?').get(doc.module_id).p;
    const insCh = db.prepare('INSERT INTO chapters(module_id, document_id, title, position, page_start, page_end, summary) VALUES (?,?,?,?,?,?,?)');
    const insL = db.prepare('INSERT INTO lessons(chapter_id, title, position, page_start, page_end, summary) VALUES (?,?,?,?,?,?)');
    const insK = db.prepare('INSERT INTO knowledge_items(module_id, document_id, chapter_id, kind, title, content, extra, page_no, verified) VALUES (?,?,?,?,?,?,?,?,?)');
    const chapterIds = [];
    structure.chapters.forEach((ch, i) => {
      const id = insCh.run(doc.module_id, doc.id, ch.title, base + i, ch.page_start, ch.page_end, ch.summary || null).lastInsertRowid;
      chapterIds.push({ id, s: ch.page_start, e: ch.page_end });
      (ch.lessons || []).forEach((l, j) => insL.run(id, l.title, j, l.page_start, l.page_end, l.summary || null));
    });
    for (const it of structure.items) {
      const ch = chapterIds.find((c) => it.page_no >= c.s && it.page_no <= c.e);
      insK.run(doc.module_id, doc.id, ch?.id ?? null, it.kind, it.title.slice(0, 300), it.content, it.extra ?? null, it.page_no, it.verified ? 1 : 0);
    }
    db.prepare('UPDATE documents SET summary = COALESCE(?, summary) WHERE id = ?').run(structure.summary || null, doc.id);
  })();
}

// Persistent background job queue (SQLite-backed, survives restarts).
import fs from 'node:fs';
import { db } from '../db.js';
import { aiEnabled } from '../config.js';
import { extractPdfPages, needsOcr, renderPage, storedPath, isPdf, isImage, cleanText } from './pdf.js';
import { indexDocument } from './retrieval.js';
import { ruleBasedStructure, aiStructure, saveStructure } from './structure.js';
import { ocrImage } from './llm.js';
import { cardsFromKnowledge } from './srs.js';
import { planFor } from './plans.js';

const handlers = {
  process_document: processDocument,
};

export function enqueue(type, payload) {
  return db.prepare('INSERT INTO jobs(type, payload) VALUES (?, ?)').run(type, JSON.stringify(payload)).lastInsertRowid;
}

let running = false;
let stopped = false;
export function startWorker() {
  // Jobs that were running when the process died go back to the queue.
  db.prepare("UPDATE jobs SET status = 'queued' WHERE status = 'running'").run();
  db.prepare("UPDATE documents SET status = 'queued' WHERE status IN ('extracting','ocr','indexing','structuring')").run();
  const tick = async () => {
    if (stopped) return;
    let worked = false;
    if (!running) {
      running = true;
      try { worked = await runNext(); } finally { running = false; }
    }
    setTimeout(tick, worked ? 10 : 700); // a full queue is worked through without pauses
  };
  tick();
}
export function stopWorker() { stopped = true; }

export async function runNext() {
  // Claim atomically, so the server's worker and the import script never run the same job twice.
  const job = db.prepare(`UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = datetime('now')
                          WHERE id = (SELECT id FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1) AND status = 'queued'
                          RETURNING *`).get();
  if (!job) return false;
  try {
    await handlers[job.type](JSON.parse(job.payload));
    db.prepare("UPDATE jobs SET status = 'done', updated_at = datetime('now') WHERE id = ?").run(job.id);
  } catch (err) {
    console.error(`[job ${job.id}] ${job.type} failed:`, err.message);
    db.prepare("UPDATE jobs SET status = 'error', error = ?, updated_at = datetime('now') WHERE id = ?").run(String(err.message).slice(0, 1000), job.id);
  }
  return true;
}

/** Drain the queue (used by scripts and tests). */
export async function drain() {
  while (await runNext()) { /* keep going */ }
}

const setDoc = (id, fields) => {
  const keys = Object.keys(fields);
  db.prepare(`UPDATE documents SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => fields[k]), id);
};

/** What the student reads when a file cannot be processed. Tool output names server folders, so it stays in the log. */
export function documentError(err) {
  const raw = `${err.message}\n${err.stderr || ''}`;
  if (/Incorrect password/i.test(raw)) return 'This PDF is protected by a password. Remove the password and upload it again.';
  if (/stream is empty/i.test(raw)) return 'This file is empty (0 bytes). Upload it again.';
  if (/^Command failed|Could not read PDF page count|ENOENT/.test(raw)) return 'This PDF is damaged or unreadable. Export it again, then upload the new file.';
  return String(err.message).slice(0, 500);
}
// Errors saved by earlier versions may still contain the raw tool output.
for (const d of db.prepare("SELECT id, error FROM documents WHERE error LIKE 'Command failed%'").all()) db.prepare('UPDATE documents SET error = ? WHERE id = ?').run(documentError({ message: d.error }), d.id);

async function processDocument({ documentId, forceRules = false }) {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(documentId);
  if (!doc) return;
  const file = storedPath(doc);
  try {
    if (!fs.existsSync(file)) throw new Error('Uploaded file is missing on disk');

    // STEP 1 — extract text per page.
    setDoc(doc.id, { status: 'extracting', progress: 5, error: null });
    let texts;
    if (isPdf(doc.mime)) texts = await extractPdfPages(file);
    else if (isImage(doc.mime)) texts = [''];
    else if (doc.mime.startsWith('text/')) texts = [cleanText(fs.readFileSync(file, 'utf8'))];
    else throw new Error(`Unsupported file type: ${doc.mime}`);

    // STEP 1b — OCR for scanned pages (vision model), when AI is available.
    const scanned = texts.map((t, i) => (needsOcr(t) ? i : -1)).filter((i) => i >= 0);
    let ocrDone = 0;
    if (scanned.length && aiEnabled()) {
      setDoc(doc.id, { status: 'ocr', progress: 10 });
      for (const i of scanned) {
        const png = isImage(doc.mime) ? fs.readFileSync(file) : fs.readFileSync(await renderPage(file, doc.id, i + 1, 150));
        try {
          texts[i] = await ocrImage({ png, userId: doc.user_id, hint: `${doc.title}, page ${i + 1}` });
          ocrDone++;
        } catch (e) {
          console.warn(`[doc ${doc.id}] OCR failed on page ${i + 1}: ${e.message}`);
        }
        setDoc(doc.id, { progress: 10 + Math.round((ocrDone / scanned.length) * 40) });
      }
    }
    const ocrSet = new Set(scanned);
    db.transaction(() => {
      db.prepare('DELETE FROM pages WHERE document_id = ?').run(doc.id);
      const ins = db.prepare('INSERT INTO pages(document_id, page_no, text, source) VALUES (?,?,?,?)');
      texts.forEach((t, i) => ins.run(doc.id, i + 1, t || '', ocrSet.has(i) ? (t && !needsOcr(t) ? 'ocr' : 'none') : 'text'));
    })();
    const pendingOcr = texts.filter((t) => needsOcr(t)).length;
    setDoc(doc.id, { pages: texts.length, ocr_pages: ocrDone, pending_ocr_pages: pendingOcr, status: 'indexing', progress: 55 });

    // STEP 2 — full-text index for retrieval.
    indexDocument(doc.id);

    // STEP 3-4 — chapters, lessons, definitions, formulas, examples, exercises.
    setDoc(doc.id, { status: 'structuring', progress: 65 });
    const plan = planFor(doc.user_id);
    let structure;
    let by = 'rules';
    const usable = texts.filter((t) => !needsOcr(t)).length;
    if (!forceRules && aiEnabled() && plan.features.ai_structuring && usable > 0) {
      try {
        structure = await aiStructure(texts, doc.title, doc.user_id);
        by = 'ai';
      } catch (e) {
        console.warn(`[doc ${doc.id}] AI structuring failed, using rules: ${e.message}`);
      }
    }
    if (!structure) structure = ruleBasedStructure(texts, doc.title);
    if (doc.module_id) {
      saveStructure(doc, structure);
      // STEP 5 — flashcards from verified definitions and formulas.
      cardsFromKnowledge(doc.user_id, doc.module_id, doc.id);
    }
    setDoc(doc.id, { status: 'ready', progress: 100, structured_by: by });
  } catch (err) {
    setDoc(doc.id, { status: 'error', error: documentError(err) });
    throw err;
  }
}

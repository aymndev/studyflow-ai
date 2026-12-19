// PDF extraction and rendering via poppler-utils (pdftotext / pdfinfo / pdftoppm).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const run = promisify(execFile);
const MAX_BUF = 256 * 1024 * 1024;

export const uploadsDir = path.join(config.dataDir, 'uploads');
export const cacheDir = path.join(config.dataDir, 'cache');
fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });

export async function pdfPageCount(file) {
  const { stdout } = await run('pdfinfo', [file], { maxBuffer: MAX_BUF });
  const m = stdout.match(/^Pages:\s+(\d+)/m);
  if (!m) throw new Error('Could not read PDF page count');
  return Number(m[1]);
}

/** Returns an array of page texts (index 0 = page 1). */
export async function extractPdfPages(file) {
  const pages = await pdfPageCount(file);
  const { stdout } = await run('pdftotext', ['-enc', 'UTF-8', file, '-'], { maxBuffer: MAX_BUF });
  const parts = stdout.split('\f');
  const out = [];
  for (let i = 0; i < pages; i++) out.push(cleanText(parts[i] || ''));
  return out;
}

export function cleanText(t) {
  return t
    .replace(/\r/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A page "needs OCR" when it has almost no extractable characters. */
export function needsOcr(text) {
  return (text || '').replace(/\s+/g, '').length < 25;
}

const rendering = new Map(); // output path → promise, so simultaneous requests share one render

/** Render one page to PNG (cached). Returns absolute path. */
export function renderPage(file, docId, pageNo, dpi = 110) {
  const dir = path.join(cacheDir, String(docId));
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `p${pageNo}-${dpi}.png`);
  if (rendering.has(out)) return rendering.get(out);
  if (fs.existsSync(out)) return Promise.resolve(out);
  const prefix = path.join(dir, `tmp-${pageNo}-${dpi}-${process.pid}`);
  const job = run('pdftoppm', ['-f', String(pageNo), '-l', String(pageNo), '-r', String(dpi), '-png', '-singlefile', file, prefix], { maxBuffer: MAX_BUF })
    .then(() => { fs.renameSync(`${prefix}.png`, out); return out; })
    .finally(() => rendering.delete(out));
  rendering.set(out, job);
  return job;
}

export function storedPath(doc) {
  return path.join(uploadsDir, doc.stored_name);
}

export function isPdf(mime) { return mime === 'application/pdf'; }
export function isImage(mime) { return /^image\/(png|jpe?g|webp|gif)$/.test(mime); }

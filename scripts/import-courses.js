#!/usr/bin/env node
// Import a folder of courses (~/Downloads by default) into StudyFlow AI as modules, then process every document.
// To describe your own modules: cp scripts/courses.example.js scripts/courses.local.js, then edit the copy.
// Usage:
//   npm run import-courses -- --email you@example.com [--password "secret123" --name "Salma"] [--root ~/Downloads] [--dry-run]
// If the account exists, documents are added to it (no password needed). Running it again only adds new files.
//
// Two sources:
//  1. Module folders (the `dir` of each module): every PDF / scan inside goes to that module.
//  2. Loose files anywhere else under the root (up to 3 folders deep): each PDF is placed by
//     the "Module : …" / "Cours : …" line of its first pages, then by keywords in its name and text.
//     Files that match no module are listed, not guessed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { db } from '../server/db.js';
import { uploadsDir } from '../server/services/pdf.js';
import { registerDocument, guessKind } from '../server/routes/documents.js';
import { drain } from '../server/services/jobs.js';
import { aiEnabled } from '../server/config.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]?.startsWith('--') ? true : arr[i + 1] ?? true]] : acc), []));
const root = String(args.root || path.join(os.homedir(), 'Downloads')).replace(/^~/, os.homedir());
const email = String(args.email || '').toLowerCase();
const dryRun = Boolean(args['dry-run']);
if (!email || email === 'true') { console.error('Missing --email'); process.exit(1); }

// The course list: your own scripts/courses.local.js if it exists, otherwise the example.
const own = new URL('./courses.local.js', import.meta.url);
const { INSTITUTION, CURRENT, MODULES, PHOTOS = [] } = await import(fs.existsSync(own) ? own.href : './courses.example.js');

const NOT_COURSES = /emploi du temps|emlpoi_du_temps/;
const SKIP_DIRS = new Set(['node_modules', '.venv', 'venv', '__pycache__', '.ipynb_checkpoints', '.git', 'studyflow-ai', 'github', 'site-packages']);
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const isScan = (name) => /^(whatsapp image|camscanner).*\.(jpe?g|png)$/i.test(name);
const mimeOf = (name) => (/\.pdf$/i.test(name) ? 'application/pdf' : /png$/i.test(name) ? 'image/png' : 'image/jpeg');

function walk(dir, skip = [], depth = 0, maxDepth = 8) {
  const out = [];
  if (depth > maxDepth) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !skip.includes(e.name) && !e.name.startsWith('.')) out.push(...walk(p, [], depth + 1, maxDepth)); }
    else if (/\.pdf$/i.test(e.name) || isScan(e.name)) out.push({ path: p, mime: mimeOf(e.name) });
  }
  return out;
}

function firstPagesText(file) {
  try { return execFileSync('pdftotext', ['-l', '2', file, '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }); }
  catch { return ''; }
}

/** Which module a loose file belongs to: the "Module :" / "Cours :" header first, then keywords. */
export function classify(name, text) {
  const t = fold(text);
  const headers = [...t.matchAll(/(?:module|cours)\s*:\s*([^\n]{3,90})/g)].map((m) => m[1]);
  for (const h of headers) {
    const m = MODULES.find((x) => x.match.test(h));
    if (m) return m;
  }
  const hay = `${fold(name)}\n${t.slice(0, 4000)}`;
  return MODULES.find((x) => x.match.test(hay)) || null;
}

async function main() {
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    if (dryRun || !args.password || String(args.password).length < 8) {
      console.error(`No account for ${email}. Create it in the app first (or pass --password, 8+ characters, to create it here).`);
      process.exit(1);
    }
    const isFirst = db.prepare('SELECT COUNT(*) n FROM users').get().n === 0;
    const id = db.prepare('INSERT INTO users(email, password_hash, name, role, plan, locale, explain_lang) VALUES (?,?,?,?,?,?,?)')
      .run(email, bcrypt.hashSync(String(args.password), 12), args.name || email.split('@')[0], isFirst ? 'admin' : 'student', 'premium', 'fr', 'fr').lastInsertRowid;
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    console.log(`Created account ${email}${isFirst ? ' (admin)' : ''}`);
  }

  // Academic structure from the course list. Editable in the app.
  const unit = (kind, name, parent) => db.prepare('SELECT id FROM org_units WHERE user_id = ? AND kind = ? AND name = ?').get(user.id, kind, name)?.id
    ?? db.prepare('INSERT INTO org_units(user_id, parent_id, kind, name) VALUES (?,?,?,?)').run(user.id, parent ?? null, kind, name).lastInsertRowid;
  const department = () => unit('department', INSTITUTION.department, unit('faculty', INSTITUTION.faculty, unit('university', INSTITUTION.university)));
  const semesterId = (term) => unit('semester', term.semester, unit('year', term.year, department()));
  if (!dryRun) db.prepare('UPDATE users SET current_semester_id = ? WHERE id = ?').run(semesterId(CURRENT), user.id);

  const moduleId = (m) => {
    const found = db.prepare('SELECT id FROM modules WHERE user_id = ? AND name = ?').get(user.id, m.name);
    if (found) return found.id;
    return db.prepare('INSERT INTO modules(user_id, semester_id, name, code, professor, color, icon) VALUES (?,?,?,?,?,?,?)')
      .run(user.id, semesterId(m.term), m.name, m.code, m.professor, m.color, m.icon).lastInsertRowid;
  };
  const known = new Set(db.prepare('SELECT sha256 FROM documents WHERE user_id = ?').all(user.id).map((r) => r.sha256));
  const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

  let queued = 0, dups = 0;
  const add = (m, f, { title, kind } = {}) => {
    const base = path.basename(f.path);
    const h = sha(f.path);
    if (known.has(h)) { dups++; return '='; }
    known.add(h);
    const k = kind || (/mini projet/i.test(base) ? 'other' : guessKind(base));
    if (dryRun) { queued++; return `+ [${k}]`; }
    const stored = path.join(uploadsDir, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(base).toLowerCase()}`);
    fs.copyFileSync(f.path, stored);
    registerDocument({
      userId: user.id, moduleId: moduleId(m),
      file: { path: stored, originalname: base, mimetype: f.mime, size: fs.statSync(stored).size },
      title: title || base.replace(/\.[a-z0-9]+$/i, '').replace(/\s+/g, ' ').trim(), kind: k,
    });
    queued++;
    return `+ [${k}]`;
  };

  // 1. Module folders.
  const moduleDirs = new Set();
  for (const m of MODULES.filter((x) => x.dir)) {
    const dir = path.join(root, m.dir);
    if (!fs.existsSync(dir)) { console.log(`- skip ${m.dir} (not found)`); continue; }
    moduleDirs.add(m.dir);
    const files = walk(dir, m.skip || []);
    console.log(`\n${m.name} (${m.dir}/): ${files.length} file(s)`);
    for (const f of files) { const r = add(m, f); if (r !== '=') console.log(`  ${r} ${path.basename(f.path)}`); }
  }

  // 2. Loose files.
  const loose = [];
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    const p = path.join(root, e.name);
    if (e.isDirectory()) { if (!moduleDirs.has(e.name) && !SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) loose.push(...walk(p, [], 1, 3)); }
    else if (/\.pdf$/i.test(e.name) || isScan(e.name)) loose.push({ path: p, mime: mimeOf(e.name) });
  }
  console.log(`\nOther files under ${root}: ${loose.length}`);
  const unplaced = [];
  for (const f of loose) {
    const base = path.basename(f.path);
    const rel = path.relative(root, f.path);
    if (NOT_COURSES.test(fold(base))) continue;
    if (f.mime !== 'application/pdf') {
      const rule = PHOTOS.find((x) => x.test.test(base));
      if (!rule) { unplaced.push(`${rel} (photo: content unknown without OCR)`); continue; }
      const m = MODULES.find((x) => x.name === rule.module);
      const r = add(m, f, { kind: 'exam', title: typeof rule.title === 'function' ? rule.title(base) : rule.title });
      if (r !== '=') console.log(`  ${r} ${rel} → ${m.name}`);
      continue;
    }
    const m = classify(base, firstPagesText(f.path));
    if (!m) { if (!known.has(sha(f.path))) unplaced.push(rel); continue; }
    const r = add(m, f);
    if (r !== '=') console.log(`  ${r} ${rel} → ${m.name}`);
  }
  if (unplaced.length) console.log(`\nNot imported (no module recognised — upload them from the app if you want them):\n${unplaced.map((u) => `  ? ${u}`).join('\n')}`);

  if (dryRun) { console.log(`\nDry run: ${queued} new file(s) would be imported, ${dups} already there.`); return; }
  console.log(`\nProcessing ${queued} new document(s)${aiEnabled() ? ' with AI structuring + OCR' : ' (rule-based; AI disabled)'}…`);
  const t0 = Date.now();
  await drain();
  const rows = db.prepare(`SELECT d.title, d.status, d.pages, d.pending_ocr_pages, d.error, m.name module
                           FROM documents d JOIN modules m ON m.id = d.module_id WHERE d.user_id = ?`).all(user.id);
  const byModule = {};
  for (const r of rows) {
    const b = (byModule[r.module] ||= { docs: 0, ready: 0, ocr: 0 });
    b.docs++; if (r.status === 'ready') b.ready++; if (r.pending_ocr_pages) b.ocr++;
  }
  console.log('');
  for (const [name, b] of Object.entries(byModule)) console.log(`  ${name}: ${b.ready}/${b.docs} ready${b.ocr ? `, ${b.ocr} with scanned pages awaiting OCR` : ''}`);
  for (const r of rows.filter((x) => x.status === 'error')) console.log(`  ✗ [${r.module}] ${r.title}: ${String(r.error).split('\n').pop()}`);
  console.log(`\nDone in ${Math.round((Date.now() - t0) / 1000)}s: ${queued} added, ${dups} already imported.`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main().catch((e) => { console.error(e); process.exit(1); });

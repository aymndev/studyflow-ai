// End-to-end API tests on a real course PDF. Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startMock, calls } from './mock-anthropic.js';

const SAMPLE = process.env.SAMPLE_PDF || path.resolve(import.meta.dirname, 'fixtures', 'sample-course.pdf');
let base, server, mock, mod, docId;
let cookie = '';

async function api(method, url, body, { raw = false, form } = {}) {
  const headers = { cookie };
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers, body: payload });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/** Read a server-sent-events response into [{event, data}]. */
async function readSSE(res) {
  const text = await res.text();
  return text.split('\n\n').filter((b) => b.startsWith('event:')).map((b) => {
    const [e, d] = b.split('\n');
    return { event: e.slice(7), data: JSON.parse(d.slice(6)) };
  });
}

before(async () => {
  mock = await startMock();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studyflow-test-'));
  process.env.DATA_DIR = dir;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  // Do not let the developer's own .env (sign-up limits, public address) change the results.
  for (const k of ['ADMIN_EMAIL', 'ALLOWED_EMAILS', 'APP_URL', 'TRUST_PROXY', 'SMTP_URL']) process.env[k] = '';
  process.env.STUDYFLOW_ANTHROPIC_BASE_URL = mock.url;
  const { createApp } = await import('../server/index.js');
  const app = createApp();
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server?.close(); mock?.server.close(); });

const drain = async () => (await import('../server/services/jobs.js')).drain();

test('auth: register, me, logout, login, validation, wrong password', async () => {
  let r = await api('POST', '/api/auth/register', { name: 'Salma', email: 'a@example.com', password: 'short' });
  assert.equal(r.status, 400);
  r = await api('POST', '/api/auth/register', { name: 'Salma', email: 'a@example.com', password: 'password123' });
  assert.equal(r.status, 201);
  assert.equal(r.data.user.role, 'admin', 'first account becomes admin');
  r = await api('GET', '/api/auth/me');
  assert.equal(r.data.user.email, 'a@example.com');
  await api('POST', '/api/auth/logout');
  r = await api('GET', '/api/auth/me');
  assert.equal(r.status, 401);
  r = await api('POST', '/api/auth/login', { email: 'a@example.com', password: 'nope-nope' });
  assert.equal(r.status, 401);
  r = await api('POST', '/api/auth/login', { email: 'A@Example.com', password: 'password123' });
  assert.equal(r.status, 200);
});

test('password reset flow (token from server log when SMTP is not configured)', async () => {
  const logs = [];
  const orig = console.log;
  console.log = (...a) => { logs.push(a.join(' ')); };
  const r = await api('POST', '/api/auth/forgot', { email: 'a@example.com' });
  console.log = orig;
  assert.equal(r.status, 200);
  const token = logs.join('\n').match(/token=([\w-]+)/)?.[1];
  assert.ok(token, 'reset link logged');
  const saved = cookie;
  let rr = await api('POST', '/api/auth/reset', { token, password: 'newpassword1' });
  assert.equal(rr.status, 200);
  rr = await api('POST', '/api/auth/reset', { token, password: 'again12345' });
  assert.equal(rr.status, 400, 'token is single-use');
  cookie = saved;
  rr = await api('POST', '/api/auth/login', { email: 'a@example.com', password: 'newpassword1' });
  assert.equal(rr.status, 200);
});

test('academic structure: org units and modules', async () => {
  const u = await api('POST', '/api/org', { kind: 'university', name: 'Test University' });
  assert.equal(u.status, 201);
  const s = await api('POST', '/api/org', { kind: 'semester', name: 'S3', parent_id: u.data.unit.id });
  assert.equal(s.status, 201);
  const bad = await api('POST', '/api/org', { kind: 'university', name: 'X', parent_id: s.data.unit.id });
  assert.equal(bad.status, 400, 'hierarchy order enforced');
  const m = await api('POST', '/api/modules', { name: 'Big Data & NoSQL', semester_id: s.data.unit.id, exam_date: '2099-01-10' });
  assert.equal(m.status, 201);
  mod = m.data.module;
});

test('upload a real PDF: extraction, AI structuring with page verification, flashcards, search', async () => {
  assert.ok(fs.existsSync(SAMPLE), `sample PDF missing: ${SAMPLE}`);
  const form = new FormData();
  form.append('module_id', String(mod.id));
  form.append('files', new Blob([fs.readFileSync(SAMPLE)], { type: 'application/pdf' }), 'Big Data et NOSQL - Ch1.pdf');
  const up = await api('POST', '/api/documents/upload', undefined, { form });
  assert.equal(up.status, 201, JSON.stringify(up.data));
  docId = up.data.documents[0].id;
  await drain();
  const d = await api('GET', `/api/documents/${docId}`);
  assert.equal(d.data.document.status, 'ready', d.data.document.error);
  assert.equal(d.data.document.structured_by, 'ai');
  assert.ok(d.data.document.pages > 10);
  assert.equal(d.data.chapters.length, 1);
  assert.equal(d.data.chapters[0].lessons.length, 2);
  const defs = d.data.items.filter((i) => i.kind === 'definition').map((i) => i.title);
  assert.ok(!defs.includes('Invented term'), 'item not found on its page is dropped');
  assert.equal(d.data.items.find((i) => i.title === 'Données')?.page_no, 6, 'off-by-one page corrected to where the text really is');

  const pages = await api('GET', `/api/documents/${docId}/pages?from=1&to=2`);
  assert.equal(pages.data.pages.length, 2);
  const img = await api('GET', `/api/documents/${docId}/page/1.png`, undefined, { raw: true });
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');

  const s = await api('GET', '/api/documents/search?q=donnees%20volumineuses');
  assert.ok(Array.isArray(s.data.results));
  const s2 = await api('GET', '/api/documents/search?q=NoSQL');
  assert.ok(s2.data.results.length > 0, 'full-text search finds course pages');

  const dup = new FormData();
  dup.append('module_id', String(mod.id));
  dup.append('files', new Blob([fs.readFileSync(SAMPLE)], { type: 'application/pdf' }), 'copy.pdf');
  const up2 = await api('POST', '/api/documents/upload', undefined, { form: dup });
  assert.equal(up2.data.documents[0].duplicate, true, 'same file is not imported twice');
});

test('rule-based engine when AI is not used', async () => {
  const r = await api('POST', `/api/documents/${docId}/reprocess`, { engine: 'rules' });
  assert.equal(r.status, 200);
  await drain();
  const d = await api('GET', `/api/documents/${docId}`);
  assert.equal(d.data.document.structured_by, 'rules');
  assert.ok(d.data.chapters[0].lessons.length >= 1);
  await api('POST', `/api/documents/${docId}/reprocess`, {});
  await drain();
});

test('study chat streams a grounded answer with sources and persists the conversation', async () => {
  const res = await api('POST', '/api/ai/chat', { module_id: mod.id, message: "C'est quoi le Big Data ?" }, { raw: true });
  assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const events = await readSSE(res);
  const meta = events.find((e) => e.event === 'meta');
  assert.ok(meta.data.sources.length > 0, 'retrieved course passages');
  assert.ok(meta.data.sources[0].page_no >= 1);
  const text = events.filter((e) => e.event === 'delta').map((e) => e.data.t).join('');
  assert.match(text, /\[S1\]/);
  assert.ok(events.some((e) => e.event === 'done'));
  const conv = await api('GET', `/api/ai/conversations/${meta.data.conversation_id}`);
  assert.equal(conv.data.messages.length, 2);
  const lastReq = calls.at(-1).body;
  assert.match(JSON.stringify(lastReq.messages), /<sources>/, 'sources were sent to the model');
  assert.equal(lastReq.model, 'claude-opus-5-5');
});

test('AI professor: interactive lesson is generated, page refs filtered, cached', async () => {
  const mm = await api('GET', `/api/modules/${mod.id}`);
  const lesson = mm.data.chapters[0].lessons[0];
  const r = await api('POST', `/api/ai/lessons/${lesson.id}/explain`, { level: 'beginner', lang: 'fr' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.cached, false);
  const intro = r.data.explanation.blocks.find((b) => b.type === 'intro');
  assert.deepEqual(intro.source_pages, [1], 'page 99 is outside the lesson and removed');
  const again = await api('POST', `/api/ai/lessons/${lesson.id}/explain`, { level: 'beginner', lang: 'fr' });
  assert.equal(again.data.cached, true);
  const view = await api('GET', `/api/ai/lessons/${lesson.id}?level=beginner&lang=fr`);
  assert.ok(view.data.explanation);
  assert.ok(view.data.pages.length >= 1);
  const ck = await api('POST', `/api/ai/lessons/${lesson.id}/check`, { concept: '3V', correct: false });
  assert.equal(ck.status, 200);
});

test('quiz: generate, answers hidden, submit, auto + AI grading, review with weak concepts', async () => {
  const g = await api('POST', '/api/quizzes/generate', { module_id: mod.id, count: 3, types: ['mcq', 'numeric', 'short'] });
  assert.equal(g.status, 201, JSON.stringify(g.data));
  const start = await api('POST', `/api/quizzes/${g.data.quiz_id}/start`, { mode: 'test' });
  assert.equal(start.data.questions.length, 3);
  for (const q of start.data.questions) {
    assert.equal(q.correct_indices, undefined, 'answers are not sent before submission');
    assert.equal(q.answer, undefined);
  }
  const aid = start.data.attempt.id;
  await api('PATCH', `/api/quizzes/attempts/${aid}`, { answers: { 0: [1] } });
  const sub = await api('POST', `/api/quizzes/attempts/${aid}/submit`, { answers: { 0: [1], 1: '1000', 2: 'des données' } });
  assert.equal(sub.status, 200);
  const rev = await api('GET', `/api/quizzes/attempts/${aid}/review`);
  const st = rev.data.questions.map((q) => q.result.status);
  assert.deepEqual(st, ['correct', 'wrong', 'partial']);
  assert.equal(rev.data.attempt.score, 2); // 1 + 0 + 0.5*2
  assert.equal(rev.data.attempt.max_score, 4);
  assert.ok(rev.data.weak_concepts.includes('Unités'));
  const study = await api('POST', `/api/quizzes/${g.data.quiz_id}/start`, { mode: 'study' });
  assert.deepEqual(study.data.questions[0].correct_indices, [1], 'study mode reveals answers on request');
});

test('flashcards: auto-created from verified definitions, SM-2 review', async () => {
  const cards = await api('GET', `/api/flashcards?module_id=${mod.id}`);
  assert.ok(cards.data.cards.length >= 1);
  assert.ok(cards.data.cards.every((c) => c.front !== 'Invented term'));
  const c = cards.data.cards[0];
  const r1 = await api('POST', `/api/flashcards/${c.id}/review`, { grade: 2 });
  assert.equal(r1.data.card.reps, 1);
  assert.equal(r1.data.card.interval_days, 1);
  const r2 = await api('POST', `/api/flashcards/${c.id}/review`, { grade: 0 });
  assert.equal(r2.data.card.reps, 0);
  assert.equal(r2.data.card.lapses, 1);
  const gen = await api('POST', '/api/flashcards/generate', { chapter_id: (await api('GET', `/api/modules/${mod.id}`)).data.chapters[0].id, count: 5 });
  assert.equal(gen.status, 201);
  assert.equal(gen.data.created, 1);
});

test('rattrapage: 3-day plan, priorities, tasks, readiness', async () => {
  const exam = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const bad = await api('POST', '/api/revision', { exam_date: new Date().toISOString().slice(0, 10), hours_per_day: 4, module_ids: [mod.id], level: 'weak' });
  assert.equal(bad.status, 400);
  const p = await api('POST', '/api/revision', { exam_date: exam, hours_per_day: 4, module_ids: [mod.id], level: 'weak', difficult_chapter_ids: [] });
  assert.equal(p.status, 201, JSON.stringify(p.data));
  const plan = await api('GET', `/api/revision/${p.data.plan_id}`);
  const days = new Set(plan.data.tasks.map((t) => t.day));
  assert.deepEqual([...days].sort(), [1, 2, 3]);
  assert.ok(plan.data.tasks.some((t) => t.kind === 'exam' && t.day === 3));
  assert.equal(plan.data.plan.generated_by, 'ai');
  const before = plan.data.readiness.score;
  for (const t of plan.data.tasks.filter((x) => x.priority === 'critical')) await api('PATCH', `/api/revision/tasks/${t.id}`, { done: true });
  const after = await api('GET', `/api/revision/${p.data.plan_id}`);
  assert.ok(after.data.readiness.score > before, 'readiness rises as tasks are done');
});

test('official exam import is labelled official and has no fake answers', async () => {
  const r = await api('POST', '/api/quizzes/official', { document_id: docId });
  assert.equal(r.status, 201);
  const q = await api('GET', '/api/quizzes?kind=exam');
  const off = q.data.quizzes.find((x) => x.id === r.data.quiz_id);
  assert.equal(off.origin, 'official');
  const s = await api('POST', `/api/quizzes/${r.data.quiz_id}/start`, { mode: 'study' });
  assert.equal(s.status, 400);
});

test('study workspace: notes, sessions, dashboard, stats, history, sync', async () => {
  const n = await api('POST', '/api/study/notes', { kind: 'bookmark', document_id: docId, page_no: 3, title: 'Les 3V', content: '' });
  assert.equal(n.status, 201);
  assert.equal(n.data.note.module_id, mod.id);
  const s = await api('POST', '/api/study/sessions', { minutes: 25, module_id: mod.id, kind: 'pomodoro' });
  assert.equal(s.data.today_minutes, 25);
  const d = await api('GET', '/api/study/dashboard');
  assert.equal(d.status, 200);
  assert.equal(d.data.today.minutes, 25);
  assert.ok(d.data.streak >= 1);
  assert.ok(d.data.modules[0].stats.progress >= 0);
  assert.ok(d.data.recommendations.length > 0);
  const st = await api('GET', '/api/study/stats');
  assert.ok(st.data.weak_concepts.length > 0);
  const h = await api('GET', '/api/study/history');
  assert.ok(h.data.activity.length > 0);
  const sy = await api('GET', '/api/study/sync');
  assert.ok(sy.data.flashcards.length > 0);
});

test('plans & limits: free user is limited and gated; admin manages plans with audit log', async () => {
  const adminCookie = cookie;
  cookie = '';
  await api('POST', '/api/auth/register', { name: 'Student', email: 's@example.com', password: 'password123' });
  const me = await api('GET', '/api/auth/me');
  assert.equal(me.data.user.role, 'student');
  const m = await api('POST', '/api/modules', { name: 'M' });
  const solve = await api('POST', '/api/ai/solve', undefined, { form: (() => { const f = new FormData(); f.append('text', '2+2'); return f; })() });
  assert.equal(solve.status, 402, 'solver is a Pro feature');
  const rev = await api('POST', '/api/revision', { exam_date: '2099-01-01', hours_per_day: 2, module_ids: [m.data.module.id], level: 'weak' });
  assert.equal(rev.status, 402);
  const adm = await api('GET', '/api/admin/overview');
  assert.equal(adm.status, 403, 'students cannot reach admin');
  const studentId = me.data.user.id;

  cookie = adminCookie;
  const plans = (await api('GET', '/api/admin/plans')).data.plans;
  plans.free.limits.ai_messages_per_day = 1;
  assert.equal((await api('PUT', '/api/admin/plans', { plans })).status, 200);
  assert.equal((await api('PATCH', `/api/admin/users/${studentId}`, { plan: 'pro' })).status, 200);
  const audit = await api('GET', '/api/admin/audit');
  assert.ok(audit.data.entries.some((e) => e.action === 'admin.plans_update'));
  assert.ok(audit.data.entries.some((e) => e.action === 'admin.user_update'));

  // Back to the student: now Pro; limit on a free account is enforced.
  await api('PATCH', `/api/admin/users/${studentId}`, { plan: 'free' });
  cookie = '';
  await api('POST', '/api/auth/login', { email: 's@example.com', password: 'password123' });
  const c1 = await api('POST', '/api/ai/chat', { module_id: m.data.module.id, message: 'bonjour' }, { raw: true });
  await c1.text();
  const c2 = await api('POST', '/api/ai/chat', { module_id: m.data.module.id, message: 'encore' });
  assert.equal(c2.status, 402, 'daily AI message limit enforced');
  cookie = adminCookie;
});

test('isolation: a user cannot read another user\'s documents', async () => {
  const adminCookie = cookie;
  cookie = '';
  await api('POST', '/api/auth/login', { email: 's@example.com', password: 'password123' });
  assert.equal((await api('GET', `/api/documents/${docId}`)).status, 404);
  assert.equal((await api('GET', `/api/documents/${docId}/file`, undefined, { raw: true })).status, 404);
  assert.equal((await api('GET', `/api/modules/${mod.id}`)).status, 404);
  const s = await api('GET', '/api/documents/search?q=NoSQL');
  assert.equal(s.data.results.length, 0, 'search is scoped to the user');
  cookie = adminCookie;
});

test('accented file names keep their accents in the document title', async () => {
  const form = new FormData();
  form.append('files', new Blob(['Définition : Une série est une suite de termes.'], { type: 'text/plain' }), 'Série 1 - Complexité.txt');
  const up = await api('POST', '/api/documents/upload', undefined, { form });
  assert.equal(up.status, 201);
  assert.equal(up.data.documents[0].title, 'Série 1 - Complexité');
  assert.equal(up.data.documents[0].kind, 'td');
});

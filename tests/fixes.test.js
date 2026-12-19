// Regressions found while checking every page: page images, big selections, highlights, unreadable files.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SAMPLE = path.resolve(import.meta.dirname, 'fixtures', 'sample-course.pdf');
let base, server, cookie, mod, drain;

const call = async (method, url, body) => {
  const form = body instanceof FormData;
  const r = await fetch(`${base}/api${url}`, { method, headers: { cookie: cookie || '', ...(form ? {} : { 'content-type': 'application/json' }) }, body: form ? body : body && JSON.stringify(body) });
  return { status: r.status, headers: r.headers, data: await r.json().catch(() => null) };
};
const upload = async (files) => {
  const fd = new FormData();
  fd.append('module_id', String(mod));
  for (const [name, type, content] of files) fd.append('files', new Blob([content], { type }), name);
  const r = await call('POST', '/documents/upload', fd);
  await drain();
  return r;
};

before(async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'studyflow-fix-'));
  for (const k of ['ANTHROPIC_API_KEY', 'APP_URL', 'ADMIN_EMAIL', 'ALLOWED_EMAILS', 'TRUST_PROXY', 'SMTP_URL']) process.env[k] = '';
  const { createApp } = await import('../server/index.js');
  ({ drain } = await import('../server/services/jobs.js'));
  await new Promise((r) => { server = createApp().listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'X', email: 'x@example.com', password: 'password123' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];
  mod = (await call('POST', '/modules', { name: 'Module' })).data.module.id;
});
after(() => server?.close());

test('one page image requested several times at once is rendered once and always served', async () => {
  const r = await upload([['cours.pdf', 'application/pdf', fs.readFileSync(SAMPLE)]]);
  const id = r.data.documents[0].id;
  const all = await Promise.all(Array.from({ length: 6 }, () => fetch(`${base}/api/documents/${id}/page/3.png`, { headers: { cookie } })));
  assert.deepEqual(all.map((x) => x.status), [200, 200, 200, 200, 200, 200]);
  for (const x of all) assert.ok((await x.arrayBuffer()).byteLength > 1000);
});

test('more than 10 files in one request gets a clear answer, not a server error', async () => {
  const r = await upload(Array.from({ length: 11 }, (_, i) => [`n${i}.txt`, 'text/plain', `note ${i}`]));
  assert.equal(r.status, 400);
  assert.match(r.data.error, /10 at most/);
});

test('search marks the words found, not the quotation marks of the course', async () => {
  await upload([['guillemets.txt', 'text/plain', 'Le « perceptron » est un neurone artificiel. Un perceptron calcule une somme pondérée de ses entrées.']]);
  const r = await call('GET', '/documents/search?q=perceptron');
  const hit = JSON.stringify(r.data);
  assert.match(hit, /«/);
  assert.match(hit, /\uE000perceptron\uE001/i);
});

test('an unreadable PDF is explained without exposing server folders', async () => {
  const r = await upload([['vide.pdf', 'application/pdf', ''], ['casse.pdf', 'application/pdf', '%PDF-1.4 not really a pdf']]);
  const docs = (await call('GET', `/modules/${mod}`)).data.documents.filter((d) => r.data.documents.some((x) => x.id === d.id));
  assert.equal(docs.length, 2);
  for (const d of docs) {
    assert.equal(d.status, 'error');
    assert.match(d.error, /empty|damaged/);
    assert.ok(!d.error.includes(process.env.DATA_DIR) && !/Command failed/.test(d.error));
  }
});

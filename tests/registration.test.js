// Registration rules for a server reachable from the internet: ADMIN_EMAIL + ALLOWED_EMAILS.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let base, server;

before(async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'studyflow-reg-'));
  process.env.ANTHROPIC_API_KEY = '';
  process.env.APP_URL = '';
  process.env.ADMIN_EMAIL = 'owner@example.com';
  process.env.ALLOWED_EMAILS = 'friend@example.com, @school.example.ma';
  process.env.TRUST_PROXY = '1';
  const { createApp } = await import('../server/index.js');
  const app = createApp();
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());

const register = (email, ip) => fetch(`${base}/api/auth/register`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
  body: JSON.stringify({ name: 'X', email, password: 'password123' }),
}).then(async (r) => ({ status: r.status, data: await r.json() }));

test('only listed emails can register; the first account is not admin unless it is ADMIN_EMAIL', async () => {
  const first = await register('friend@example.com', '10.0.0.1');
  assert.equal(first.status, 201);
  assert.equal(first.data.user.role, 'student');

  const stranger = await register('stranger@example.com', '10.0.0.2');
  assert.equal(stranger.status, 403);
  assert.equal(stranger.data.code, 'registration_closed');

  const domain = await register('student@school.example.ma', '10.0.0.3');
  assert.equal(domain.status, 201);

  const owner = await register('owner@example.com', '10.0.0.4');
  assert.equal(owner.status, 201);
  assert.equal(owner.data.user.role, 'admin');
});

test('behind a proxy, the rate limit counts each client separately', async () => {
  // 10 sign-ups per 15 min per client: one client is blocked, another is not.
  let last;
  for (let i = 0; i < 11; i++) last = await register(`nobody${i}@example.com`, '10.9.9.9');
  assert.equal(last.status, 429);
  const other = await register('friend2@school.example.ma', '10.8.8.8');
  assert.equal(other.status, 201);
});

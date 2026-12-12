process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');
const { rateLimit } = require('../src/middleware/rateLimit');

async function serve(limiter) {
  const app = express(); app.use(express.json());
  app.post('/x', limiter, (req, res) => res.json({ ok: true }));
  const server = http.createServer(app); await new Promise((r) => server.listen(0, r));
  const call = (body) => fetch(`http://127.0.0.1:${server.address().port}/x`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  return { call, close: () => server.close() };
}

test('rate limiter: allows up to max, then answers 429 with Retry-After; separate keys are separate', async () => {
  const s = await serve(rateLimit({ windowMs: 60000, max: 3, key: (req) => req.body.email, force: true }));
  const codes = []; for (let i = 0; i < 5; i += 1) codes.push((await s.call({ email: 'a@x.test' })).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  const blocked = await s.call({ email: 'a@x.test' });
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  assert.equal((await s.call({ email: 'b@x.test' })).status, 200, 'another email is unaffected');
  s.close();
});

test('rate limiter: the window resets', async () => {
  const s = await serve(rateLimit({ windowMs: 150, max: 1, force: true }));
  assert.equal((await s.call()).status, 200); assert.equal((await s.call()).status, 429);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await s.call()).status, 200);
  s.close();
});

test('rate limiter is off in the test environment unless forced (so normal tests are not throttled)', async () => {
  const s = await serve(rateLimit({ windowMs: 60000, max: 1 }));
  assert.equal((await s.call()).status, 200); assert.equal((await s.call()).status, 200);
  s.close();
});

process.env.JWT_SECRET = 'test-secret';
process.env.FRONTEND_URL = 'http://localhost:5173';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const Therapist = require('../src/models/Therapist');

let server; let base; let token;
const api = async (method, path, body, tok) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null), res };
};

before(async () => {
  process.env.MONGO_URI = process.env.TEST_MONGO_URI || '';
  await connectDB();
  if (process.env.TEST_MONGO_URI) await require('mongoose').connection.dropDatabase();
  await Therapist.init();
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  if (process.env.TEST_MONGO_URI) await require('mongoose').connection.dropDatabase();
  await disconnectDB();
});

test('register hashes password and generates slug', async () => {
  const r = await api('POST', '/api/auth/register', { name: 'Dr. Test Person', email: 'Test@Example.com', password: 'Passw0rd!x' });
  assert.equal(r.status, 201);
  assert.equal(r.body.therapist.slug, 'dr-test-person');
  assert.ok(r.body.token);
  assert.equal(r.body.therapist.passwordHash, undefined);
  const stored = await Therapist.findOne({ email: 'test@example.com' }).select('+passwordHash');
  assert.notEqual(stored.passwordHash, 'Passw0rd!x');
  assert.match(stored.passwordHash, /^\$2[aby]\$/);
  token = r.body.token;
});

test('duplicate names get unique slugs', async () => {
  const r = await api('POST', '/api/auth/register', { name: 'Dr. Test Person', email: 'other@example.com', password: 'Passw0rd!x' });
  assert.equal(r.status, 201);
  assert.equal(r.body.therapist.slug, 'dr-test-person-2');
});

test('reserved word names never become routes-colliding slugs', async () => {
  const r = await api('POST', '/api/auth/register', { name: 'Login', email: 'login@example.com', password: 'Passw0rd!x' });
  assert.equal(r.status, 201);
  assert.notEqual(r.body.therapist.slug, 'login');
});

test('duplicate email and weak input are rejected', async () => {
  assert.equal((await api('POST', '/api/auth/register', { name: 'X Y', email: 'test@example.com', password: 'Passw0rd!x' })).status, 409);
  assert.equal((await api('POST', '/api/auth/register', { name: 'X Y', email: 'bad', password: 'short' })).status, 400);
});

test('login works, wrong password fails', async () => {
  const ok = await api('POST', '/api/auth/login', { email: 'test@example.com', password: 'Passw0rd!x' });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.token);
  const bad = await api('POST', '/api/auth/login', { email: 'test@example.com', password: 'wrongwrong' });
  assert.equal(bad.status, 401);
});

test('protected routes need a valid JWT', async () => {
  assert.equal((await api('GET', '/api/auth/me')).status, 401);
  assert.equal((await api('GET', '/api/auth/me', null, 'garbage')).status, 401);
  const me = await api('GET', '/api/auth/me', null, token);
  assert.equal(me.status, 200);
  assert.equal(me.body.therapist.email, 'test@example.com');
  assert.equal((await api('PUT', '/api/therapists/me', { name: 'Hacker' })).status, 401);
});

test('profile edit saves fields, services and validates them', async () => {
  const r = await api('PUT', '/api/therapists/me', {
    title: 'Counsellor', tagline: 'Hello', bio: 'About me', specializations: ['Anxiety'], languages: ['English'],
    services: [{ name: 'Session', durationMinutes: 60, pricePaise: 150000 }],
  }, token);
  assert.equal(r.status, 200);
  assert.equal(r.body.therapist.services.length, 1);
  const bad = await api('PUT', '/api/therapists/me', { services: [{ name: 'Odd', durationMinutes: 50, pricePaise: 100 }] }, token);
  assert.equal(bad.status, 400);
});

test('slug can be changed once unique, not if taken or reserved', async () => {
  assert.equal((await api('PUT', '/api/therapists/me', { slug: 'dr-test-person-2' }, token)).status, 409);
  assert.equal((await api('PUT', '/api/therapists/me', { slug: 'dashboard' }, token)).status, 400);
  assert.equal((await api('PUT', '/api/therapists/me', { slug: 'Bad Slug!' }, token)).status, 400);
  const ok = await api('PUT', '/api/therapists/me', { slug: 'test-therapy' }, token);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.therapist.slug, 'test-therapy');
  const check = await api('GET', '/api/therapists/slug-check/dr-test-person-2');
  assert.equal(check.body.available, false);
});

test('public profile exposes only safe fields', async () => {
  const r = await api('GET', '/api/therapists/slug/test-therapy');
  assert.equal(r.status, 200);
  assert.equal(r.body.therapist.name, 'Dr. Test Person');
  assert.equal(r.body.therapist.email, undefined);
  assert.equal(r.body.therapist.passwordHash, undefined);
  assert.equal(r.body.therapist.subscriptionTier, undefined);
  assert.equal((await api('GET', '/api/therapists/slug/nobody-here')).status, 404);
});

test('share route returns Open Graph tags', async () => {
  const res = await fetch(`${base}/share/test-therapy`);
  const html = await res.text();
  assert.match(html, /property="og:title" content="Dr\. Test Person - Counsellor"/);
  assert.match(html, /og:url" content="http:\/\/localhost:5173\/test-therapy"/);
});

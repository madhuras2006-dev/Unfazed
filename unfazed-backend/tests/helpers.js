process.env.JWT_SECRET = 'test-secret';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
const http = require('http');
const mongoose = require('mongoose');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');

let server; let base; let io;

async function start() {
  process.env.MONGO_URI = process.env.TEST_MONGO_URI || '';
  await connectDB();
  if (process.env.TEST_MONGO_URI) await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await require('../src/services/tierConfigService').ensureDefaultTiers();
  server = http.createServer(app);
  io = require('../src/sockets/chatSocket').initChat(server, { origins: '*' });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
}

async function stop() {
  io.close();
  server.close();
  if (process.env.TEST_MONGO_URI) await mongoose.connection.dropDatabase();
  await disconnectDB();
}

async function api(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** Low-level request: returns status, headers and raw bytes (for PDFs and signed webhooks). */
async function raw(method, path, { body, headers = {}, token } = {}) {
  const res = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body });
  return { status: res.status, headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()) };
}

/**
 * Registers a therapist. Tests that are not about plans run on the unlimited tier so plan limits do not get
 * in the way; the plan tests pass { tier: 'free' } explicitly.
 */
async function registerTherapist(name, email, { tier = 'practice' } = {}) {
  const r = await api('POST', '/api/auth/register', { name, email, password: 'Passw0rd!x' });
  await require('../src/models/Therapist').updateOne({ _id: r.body.therapist.id }, { subscriptionTier: tier });
  return { token: r.body.token, therapist: r.body.therapist };
}

/** YYYY-MM-DD for "today + n days" in Asia/Kolkata. */
function istDate(plusDays = 0) {
  const { formatInTimeZone } = require('date-fns-tz');
  return formatInTimeZone(new Date(Date.now() + plusDays * 86400000), 'Asia/Kolkata', 'yyyy-MM-dd');
}

/** Turn off advance payment so older tests can book without paying. */
const noAdvance = (token) => api('PUT', '/api/payments/settings', { advanceBps: 0 }, token);

const allDays = (startTime = '09:00', endTime = '17:00') => [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, startTime, endTime }));

const getBase = () => base;

module.exports = { start, stop, getBase, api, raw, registerTherapist, istDate, allDays, noAdvance };

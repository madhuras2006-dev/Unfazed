const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, api, registerTherapist, istDate, allDays, noAdvance } = require('./helpers');
const Session = require('../src/models/Session');
const Waitlist = require('../src/models/Waitlist');
const { _sent } = require('../src/services/notificationService');

let A; let B; let slug; let svc60; let svc30; let svc90;
const client = (n, extra = {}) => ({ name: `Test Client ${n}`, email: `client${n}@example.test`, timezone: 'America/New_York', ...extra });
const book = (startAt, n, serviceId = svc60) => api('POST', `/api/scheduling/public/${slug}/book`, { serviceId, startAt, client: client(n) });
const slotsFor = async (serviceId, day) => (await api('GET', `/api/scheduling/public/${slug}/slots?serviceId=${serviceId}&from=${day}&to=${day}`)).body;
const hhmm = (iso) => new Date(new Date(iso).getTime() + 5.5 * 3600000).toISOString().slice(11, 16); // IST clock time

before(async () => {
  await start();
  A = await registerTherapist('Dr. Sched One', 'sched1@example.test');
  B = await registerTherapist('Dr. Sched Two', 'sched2@example.test');
  slug = A.therapist.slug;
  await noAdvance(A.token);
  const r = await api('PUT', '/api/therapists/me', {
    services: [
      { name: '30 min', durationMinutes: 30, pricePaise: 50000 },
      { name: '60 min', durationMinutes: 60, pricePaise: 150000 },
      { name: '90 min', durationMinutes: 90, pricePaise: 250000 },
    ],
  }, A.token);
  [svc30, svc60, svc90] = r.body.therapist.services.map((s) => s.id);
});
after(stop);

test('no availability means no slots', async () => {
  const r = await slotsFor(svc60, istDate(3));
  assert.equal(r.slots.length, 0);
});

test('availability validation rejects bad input', async () => {
  const bad1 = await api('PUT', '/api/scheduling/availability', { weeklyTemplate: [{ dayOfWeek: 1, startTime: '17:00', endTime: '09:00' }] }, A.token);
  assert.equal(bad1.status, 400);
  const bad2 = await api('PUT', '/api/scheduling/availability', { bufferMinutes: 7 }, A.token);
  assert.equal(bad2.status, 400);
  const bad3 = await api('PUT', '/api/scheduling/availability', { timezone: 'Mars/Base' }, A.token);
  assert.equal(bad3.status, 400);
  assert.equal((await api('PUT', '/api/scheduling/availability', {})).status, 401);
});

test('therapist saves weekly availability; slots respect duration, step and buffer', async () => {
  const r = await api('PUT', '/api/scheduling/availability', {
    timezone: 'Asia/Kolkata', weeklyTemplate: allDays(), bufferMinutes: 10, slotStepMinutes: 30, minNoticeHours: 0, maxAdvanceDays: 60,
  }, A.token);
  assert.equal(r.status, 200);
  const day = istDate(3);
  const s60 = (await slotsFor(svc60, day)).slots;
  assert.equal(hhmm(s60[0].startAt), '09:00');
  assert.equal(hhmm(s60[s60.length - 1].startAt), '16:00'); // 16:00-17:00 still fits
  const s30 = (await slotsFor(svc30, day)).slots;
  const s90 = (await slotsFor(svc90, day)).slots;
  assert.ok(s30.length > s60.length && s60.length > s90.length);
  assert.equal(hhmm(s90[s90.length - 1].startAt), '15:30');
});

test('booking confirms instantly and the slot (plus overlaps and buffer) disappears', async () => {
  const day = istDate(3);
  const before = (await slotsFor(svc60, day)).slots;
  const nine = before.find((s) => hhmm(s.startAt) === '09:00');
  const r = await book(nine.startAt, 1);
  assert.equal(r.status, 201);
  assert.equal(r.body.session.status, 'confirmed');
  assert.ok(r.body.intakeToken, 'new client gets an intake token');
  assert.equal(JSON.stringify(r.body).includes('portalTokenHash'), false);

  const after = (await slotsFor(svc60, day)).slots.map((s) => hhmm(s.startAt));
  assert.ok(!after.includes('09:00'));
  assert.ok(!after.includes('09:30'), 'overlapping slot removed');
  assert.ok(!after.includes('10:00'), 'buffer of 10 min blocks 10:00');
  assert.ok(after.includes('10:30'), 'next slot after buffer stays open');
  assert.ok(_sent.some((n) => n.event === 'booking.confirmed'), 'notification event fired');
});

test('booking the same slot again is rejected', async () => {
  const day = istDate(3);
  const nine = new Date(`${day}T03:30:00Z`).toISOString(); // 09:00 IST
  const r = await book(nine, 2);
  assert.equal(r.status, 409);
});

test('10 simultaneous bookings for one slot: exactly one wins', async () => {
  const day = istDate(4);
  const startAt = new Date(`${day}T05:30:00Z`).toISOString(); // 11:00 IST
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => book(startAt, 100 + i)));
  const codes = results.map((r) => r.status).sort();
  assert.equal(codes.filter((c) => c === 201).length, 1, `got ${codes}`);
  assert.equal(codes.filter((c) => c === 409).length, 9);
  assert.equal(await Session.countDocuments({ therapist: A.therapist.id, startAt: new Date(startAt) }), 1);
});

test('simultaneous bookings with DIFFERENT but overlapping times: only one wins (database guard)', async () => {
  const day = istDate(5);
  const t1 = new Date(`${day}T04:30:00Z`).toISOString(); // 10:00 IST
  const t2 = new Date(`${day}T05:00:00Z`).toISOString(); // 10:30 IST (overlaps a 60-min session)
  const results = await Promise.all([book(t1, 200), book(t2, 201), book(t1, 202), book(t2, 203)]);
  assert.equal(results.filter((r) => r.status === 201).length, 1);
});

test('server refuses times that were never offered', async () => {
  const day = istDate(6);
  assert.equal((await book(new Date(`${day}T03:37:00Z`).toISOString(), 300)).status, 409); // not on the 30-min grid
  assert.equal((await book(new Date(`${day}T00:00:00Z`).toISOString(), 301)).status, 409); // outside working hours
  assert.equal((await book(new Date(Date.now() - 86400000).toISOString(), 302)).status, 409); // in the past
});

test('booking validates input and timezone', async () => {
  const startAt = new Date(`${istDate(6)}T04:30:00Z`).toISOString();
  const r1 = await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc60, startAt, client: { name: 'X', email: 'bad', timezone: 'Mars/Base' } });
  assert.equal(r1.status, 400);
  assert.equal((await api('POST', '/api/scheduling/public/nobody-here/book', { serviceId: svc60, startAt, client: client(1) })).status, 404);
});

test('client timezone is stored; times are exchanged in UTC', async () => {
  const startAt = new Date(`${istDate(6)}T04:30:00Z`).toISOString();
  const r = await book(startAt, 400);
  assert.equal(r.status, 201);
  const s = await Session.findById(r.body.session.id);
  assert.equal(s.clientTimezone, 'America/New_York');
  assert.equal(s.startAt.toISOString(), startAt);
});

test('returning client does not receive a token in the booking response', async () => {
  const startAt = new Date(`${istDate(7)}T04:30:00Z`).toISOString();
  const first = await book(startAt, 500);
  assert.ok(first.body.intakeToken);
  const second = await book(new Date(`${istDate(7)}T08:30:00Z`).toISOString(), 500); // same email
  assert.equal(second.status, 201);
  assert.equal(second.body.intakeToken, null);
});

test('overrides: blocked day, blocked window, and extra open hours', async () => {
  const blockedDay = istDate(10); const windowDay = istDate(11); const openDay = istDate(12);
  await api('PUT', '/api/scheduling/availability', {
    weeklyTemplate: allDays().filter((w) => true),
    overrides: [
      { date: blockedDay, type: 'blocked', note: 'Holiday' },
      { date: windowDay, type: 'blocked', startTime: '12:00', endTime: '14:00' },
      { date: openDay, type: 'open', startTime: '18:00', endTime: '20:00' },
    ],
  }, A.token);
  assert.equal((await slotsFor(svc60, blockedDay)).slots.length, 0);
  const w = (await slotsFor(svc60, windowDay)).slots.map((s) => hhmm(s.startAt));
  assert.ok(!w.includes('12:00') && !w.includes('13:00') && !w.includes('11:30'));
  assert.ok(w.includes('11:00') && w.includes('14:00'));
  const o = (await slotsFor(svc60, openDay)).slots.map((s) => hhmm(s.startAt));
  assert.ok(o.includes('18:00') && o.includes('19:00'));
});

test('minimum notice hides near-term slots', async () => {
  await api('PUT', '/api/scheduling/availability', { weeklyTemplate: allDays('00:00', '23:30'), minNoticeHours: 48, overrides: [] }, A.token);
  const today = (await slotsFor(svc30, istDate(0))).slots;
  assert.equal(today.length, 0);
  await api('PUT', '/api/scheduling/availability', { weeklyTemplate: allDays(), minNoticeHours: 0 }, A.token);
});

test('therapist lists sessions; another therapist cannot see or change them', async () => {
  const mine = await api('GET', '/api/scheduling/sessions', null, A.token);
  assert.ok(mine.body.sessions.length >= 4);
  assert.ok(mine.body.sessions[0].client.name);
  const theirs = await api('GET', '/api/scheduling/sessions', null, B.token);
  assert.equal(theirs.body.sessions.length, 0);
  const id = mine.body.sessions[0].id;
  assert.equal((await api('PATCH', `/api/scheduling/sessions/${id}`, { status: 'cancelled' }, B.token)).status, 404);
});

test('waitlist: join, then cancelling a session frees the slot and notifies', async () => {
  const day = istDate(20);
  const startAt = new Date(`${day}T04:30:00Z`).toISOString();
  const b = await book(startAt, 600);
  assert.equal((await book(startAt, 601)).status, 409);

  const w = await api('POST', `/api/scheduling/public/${slug}/waitlist`, { serviceId: svc60, name: 'Wait Lister', email: 'waiter@example.test' });
  assert.equal(w.status, 201);
  await api('POST', `/api/scheduling/public/${slug}/waitlist`, { serviceId: svc60, name: 'Wait Lister', email: 'waiter@example.test' });
  assert.equal(await Waitlist.countDocuments({ email: 'waiter@example.test' }), 1, 'no duplicate entries');

  const c = await api('PATCH', `/api/scheduling/sessions/${b.body.session.id}`, { status: 'cancelled' }, A.token);
  assert.equal(c.status, 200);
  assert.ok(_sent.some((n) => n.event === 'waitlist.slot_opened' && n.data.email === 'waiter@example.test'));
  assert.equal((await Waitlist.findOne({ email: 'waiter@example.test' })).status, 'notified');
  assert.equal((await book(startAt, 602)).status, 201, 'slot is bookable again');
  assert.equal((await api('PATCH', `/api/scheduling/sessions/${b.body.session.id}`, { status: 'completed' }, A.token)).status, 409);
});

test('cannot mark a future session completed or no-show', async () => {
  const list = await api('GET', '/api/scheduling/sessions?status=confirmed', null, A.token);
  const id = list.body.sessions[0].id;
  assert.equal((await api('PATCH', `/api/scheduling/sessions/${id}`, { status: 'no_show' }, A.token)).status, 400);
  assert.equal((await api('PATCH', `/api/scheduling/sessions/${id}`, { status: 'bogus' }, A.token)).status, 400);
});

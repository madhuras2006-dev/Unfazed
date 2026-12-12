const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, api, registerTherapist, istDate, allDays, noAdvance } = require('./helpers');
const Session = require('../src/models/Session');
const Client = require('../src/models/Client');
const Consent = require('../src/models/Consent');

let A; let B; let svc; let ana; let ben; let anaToken;

const mkSession = (clientId, therapistId, offsetDays, status = 'completed') => {
  const startAt = new Date(Date.now() + offsetDays * 86400000);
  return Session.create({
    therapist: therapistId, client: clientId, startAt, endAt: new Date(startAt.getTime() + 3600000), status, isActive: status !== 'cancelled',
    service: { name: 'Session', durationMinutes: 60, pricePaise: 100000 },
    lockKeys: Session.buildLockKeys(therapistId, startAt, new Date(startAt.getTime() + 3600000), 0),
  });
};

before(async () => {
  await start();
  A = await registerTherapist('Dr. Crm One', 'crm1@example.test');
  B = await registerTherapist('Dr. Crm Two', 'crm2@example.test');
  await noAdvance(B.token);
});
after(stop);

test('therapist creates clients; duplicates and bad input rejected', async () => {
  const r1 = await api('POST', '/api/clients', { name: 'Ana Test', email: 'ana@example.test', tags: ['anxiety'] }, A.token);
  assert.equal(r1.status, 201);
  assert.ok(r1.body.intakeToken);
  assert.equal(r1.body.client.portalTokenHash, undefined);
  ana = r1.body.client; anaToken = r1.body.intakeToken;
  const r2 = await api('POST', '/api/clients', { name: 'Ben Test', email: 'ben@example.test', tags: ['couples', 'anxiety'] }, A.token);
  ben = r2.body.client;
  await api('POST', '/api/clients', { name: 'Chitra Test', email: 'chitra@example.test' }, A.token);
  assert.equal((await api('POST', '/api/clients', { name: 'Ana Again', email: 'ANA@example.test' }, A.token)).status, 409);
  assert.equal((await api('POST', '/api/clients', { name: 'x', email: 'nope' }, A.token)).status, 400);
  assert.equal((await api('POST', '/api/clients', { name: 'No Auth', email: 'n@example.test' })).status, 401);
});

test('list: search, filter, sort, and session stats via aggregation', async () => {
  await mkSession(ana.id, A.therapist.id, -10);
  await mkSession(ana.id, A.therapist.id, -3);
  await mkSession(ana.id, A.therapist.id, 5, 'confirmed');
  await mkSession(ana.id, A.therapist.id, -20, 'cancelled');
  await mkSession(ben.id, A.therapist.id, -30);

  const all = await api('GET', '/api/clients?sort=name', null, A.token);
  assert.deepEqual(all.body.clients.map((c) => c.name), ['Ana Test', 'Ben Test', 'Chitra Test']);
  const a = all.body.clients[0];
  assert.equal(a.sessionCount, 3, 'cancelled session not counted');
  assert.ok(Math.abs(new Date(a.lastSessionAt) - (Date.now() - 3 * 86400000)) < 5000);
  assert.ok(a.nextSessionAt);
  assert.equal(all.body.clients[2].sessionCount, 0);
  assert.equal(all.body.clients[2].lastSessionAt, undefined);

  assert.deepEqual((await api('GET', '/api/clients?sort=name&order=desc', null, A.token)).body.clients.map((c) => c.name), ['Chitra Test', 'Ben Test', 'Ana Test']);
  assert.equal((await api('GET', '/api/clients?sort=lastSession', null, A.token)).body.clients[0].name, 'Ana Test');
  assert.equal((await api('GET', '/api/clients?search=ben', null, A.token)).body.clients.length, 1);
  assert.equal((await api('GET', '/api/clients?search=.*', null, A.token)).body.clients.length, 0, 'regex characters are escaped');
  assert.equal((await api('GET', '/api/clients?tag=couples', null, A.token)).body.clients.length, 1);
  assert.deepEqual((await api('GET', '/api/clients', null, A.token)).body.tags, ['anxiety', 'couples']);
  assert.equal((await api('GET', '/api/clients?sort=bogus', null, A.token)).status, 400);
});

test('status filter and client update', async () => {
  const r = await api('PATCH', `/api/clients/${ben.id}`, { status: 'inactive', tags: ['couples'] }, A.token);
  assert.equal(r.body.client.status, 'inactive');
  assert.equal((await api('GET', '/api/clients?status=inactive', null, A.token)).body.clients.length, 1);
  assert.equal((await api('GET', '/api/clients?status=active', null, A.token)).body.clients.length, 2);
});

test('another therapist can never see or touch these clients', async () => {
  assert.equal((await api('GET', '/api/clients', null, B.token)).body.clients.length, 0);
  assert.equal((await api('GET', `/api/clients/${ana.id}`, null, B.token)).status, 404);
  assert.equal((await api('PATCH', `/api/clients/${ana.id}`, { name: 'Hacked' }, B.token)).status, 404);
  assert.equal((await api('POST', `/api/clients/${ana.id}/intake-link`, null, B.token)).status, 404);
  assert.equal((await Client.findById(ana.id)).name, 'Ana Test');
  // the same email can be a client of a different therapist
  assert.equal((await api('POST', '/api/clients', { name: 'Ana Test', email: 'ana@example.test' }, B.token)).status, 201);
});

test('client profile aggregates sessions, intake and consent history', async () => {
  const r = await api('GET', `/api/clients/${ana.id}`, null, A.token);
  assert.equal(r.status, 200);
  assert.equal(r.body.sessions.length, 4);
  assert.equal(r.body.client.intakeCompleted, false);
  assert.deepEqual(r.body.consents, []);
  assert.equal((await api('GET', '/api/clients/not-an-id', null, A.token)).status, 400);
});

test('portal: invalid token rejected; valid token shows only safe data', async () => {
  assert.equal((await api('GET', '/api/portal/totally-wrong-token-value')).status, 404);
  const r = await api('GET', `/api/portal/${anaToken}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.client.name, 'Ana Test');
  assert.equal(r.body.client.intakeCompleted, false);
  assert.equal(r.body.upcomingSessions.length, 1);
  assert.ok(r.body.consent.text.length > 50);
  const text = JSON.stringify(r.body);
  assert.ok(!text.includes('portalTokenHash') && !text.includes('"email":"crm1'));
});

const intake = (over = {}) => ({
  consent: true,
  presentingConcern: 'Feeling anxious about work and sleeping badly.',
  demographics: { dateOfBirth: '1994-05-12', gender: 'Female', occupation: 'Designer', city: 'Pune', emergencyContactName: 'Test Contact', emergencyContactPhone: '9000000000' },
  history: { previousTherapy: true, previousTherapyDetails: 'Six sessions in 2021', medications: 'None', medicalHistory: '', familyHistory: '' },
  ...over,
});

test('intake requires consent and complete essentials', async () => {
  assert.equal((await api('POST', `/api/portal/${anaToken}/intake`, intake({ consent: false }))).status, 400);
  assert.equal((await api('POST', `/api/portal/${anaToken}/intake`, intake({ presentingConcern: 'short' }))).status, 400);
  assert.equal((await api('POST', `/api/portal/${anaToken}/intake`, { consent: true })).status, 400);
  assert.equal((await api('POST', '/api/portal/wrong-token-wrong-token/intake', intake())).status, 404);
  assert.equal(await Consent.countDocuments({ client: ana.id }), 0, 'nothing saved on failure');
});

test('intake + consent saved with an auditable, server-timestamped record', async () => {
  const t0 = Date.now();
  const r = await api('POST', `/api/portal/${anaToken}/intake`, intake({ acceptedAt: '1999-01-01T00:00:00Z' }));
  assert.equal(r.status, 201);
  const records = await Consent.find({ client: ana.id });
  assert.equal(records.length, 1);
  const c = records[0];
  assert.equal(c.accepted, true);
  assert.equal(c.version, '1.0');
  assert.ok(c.text.includes('I agree'));
  assert.ok(c.acceptedAt.getTime() >= t0 - 1000, 'timestamp comes from the server, not the browser');
  assert.ok(c.ipAddress);

  const profile = await api('GET', `/api/clients/${ana.id}`, null, A.token);
  assert.equal(profile.body.client.intakeCompleted, true);
  assert.equal(profile.body.client.intake.presentingConcern, intake().presentingConcern);
  assert.equal(profile.body.consents.length, 1);
  assert.equal((await api('GET', `/api/portal/${anaToken}`)).body.client.intakeCompleted, true);
});

test('consent records are append-only', async () => {
  await assert.rejects(() => Consent.updateOne({ client: ana.id }, { accepted: false }), /append-only/);
  await assert.rejects(() => Consent.deleteMany({ client: ana.id }), /append-only/);
  const doc = await Consent.findOne({ client: ana.id });
  doc.accepted = false; await doc.save();
  assert.equal((await Consent.findOne({ client: ana.id })).accepted, true, 'immutable fields ignore changes');
});

test('regenerating the link invalidates the old one', async () => {
  const r = await api('POST', `/api/clients/${ana.id}/intake-link`, null, A.token);
  assert.equal(r.status, 200);
  assert.equal((await api('GET', `/api/portal/${anaToken}`)).status, 404);
  assert.equal((await api('GET', `/api/portal/${r.body.intakeToken}`)).status, 200);
});

test('booking through the public page creates a client who can complete intake', async () => {
  await api('PUT', '/api/therapists/me', { services: [{ name: 'Intro', durationMinutes: 30, pricePaise: 0 }] }, B.token);
  const me = await api('GET', '/api/auth/me', null, B.token);
  const svcId = me.body.therapist.services[0].id;
  await api('PUT', '/api/scheduling/availability', { weeklyTemplate: allDays(), minNoticeHours: 0 }, B.token);
  const startAt = new Date(`${istDate(2)}T04:30:00Z`).toISOString();
  const r = await api('POST', `/api/scheduling/public/${B.therapist.slug}/book`, { serviceId: svcId, startAt, client: { name: 'Dev Booker', email: 'dev@example.test', timezone: 'Asia/Kolkata' } });
  assert.equal(r.status, 201);
  const done = await api('POST', `/api/portal/${r.body.intakeToken}/intake`, intake());
  assert.equal(done.status, 201);
  const list = await api('GET', '/api/clients?search=dev', null, B.token);
  assert.equal(list.body.clients[0].intakeCompleted, true);
  assert.equal(list.body.clients[0].sessionCount, 1);
});

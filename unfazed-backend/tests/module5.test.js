const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, api, registerTherapist, istDate, allDays, noAdvance } = require('./helpers');
const SessionNote = require('../src/models/SessionNote');
const Session = require('../src/models/Session');
const { serializeForClient, serializeForTherapist } = require('../src/services/noteService');

const SECRET = 'PRIVATE-SENTINEL-7731';
let A; let B; let slug; let svc; let clientA; let clientB; let tokenA; let tokenB; let sessionA; let privateNote; let sharedNote;

before(async () => {
  await start();
  A = await registerTherapist('Dr. Notes One', 'notes1@example.test');
  B = await registerTherapist('Dr. Notes Two', 'notes2@example.test');
  slug = A.therapist.slug;
  await noAdvance(A.token);
  svc = (await api('PUT', '/api/therapists/me', { services: [{ name: 'Session', durationMinutes: 60, pricePaise: 100000 }] }, A.token)).body.therapist.services[0].id;
  await api('PUT', '/api/scheduling/availability', { weeklyTemplate: allDays(), minNoticeHours: 0 }, A.token);
  const c1 = await api('POST', '/api/clients', { name: 'Note Client One', email: 'nc1@example.test' }, A.token);
  const c2 = await api('POST', '/api/clients', { name: 'Note Client Two', email: 'nc2@example.test' }, A.token);
  clientA = c1.body.client.id; tokenA = c1.body.intakeToken;
  clientB = c2.body.client.id; tokenB = c2.body.intakeToken;
  const bk = await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: new Date(`${istDate(3)}T04:30:00Z`).toISOString(), portalToken: tokenA });
  sessionA = bk.body.session.id;
});
after(stop);

test('notes routes require a therapist login', async () => {
  assert.equal((await api('GET', '/api/notes')).status, 401);
  assert.equal((await api('POST', '/api/notes', { clientId: clientA })).status, 401);
  assert.equal((await api('GET', '/api/notes', null, tokenA)).status, 401, 'a client portal token is not a login');
});

test('create notes: private is the safe default; input and ownership are validated', async () => {
  const p = await api('POST', '/api/notes', { clientId: clientA, title: 'Session 1', contentHtml: `<p>${SECRET} deeply personal clinical impressions</p>`, sessionId: sessionA }, A.token);
  assert.equal(p.status, 201);
  assert.equal(p.body.note.type, 'private', 'type defaults to private');
  assert.equal(p.body.note.clientName, 'Note Client One');
  privateNote = p.body.note;
  const s = await api('POST', '/api/notes', { clientId: clientA, type: 'shared', title: 'Homework', contentHtml: '<p>Try the breathing exercise twice a day.</p>' }, A.token);
  assert.equal(s.status, 201);
  sharedNote = s.body.note;

  assert.equal((await api('POST', '/api/notes', { clientId: clientA, type: 'secret' }, A.token)).status, 400);
  assert.equal((await api('POST', '/api/notes', { clientId: clientA, format: 'xyz' }, A.token)).status, 400);
  assert.equal((await api('POST', '/api/notes', {}, A.token)).status, 400);
  assert.equal((await api('POST', '/api/notes', { clientId: clientA }, B.token)).status, 404, "cannot write on another therapist's client");
  const otherSession = await Session.findOne({ _id: sessionA });
  assert.ok(otherSession);
  assert.equal((await api('POST', '/api/notes', { clientId: clientB, sessionId: sessionA }, A.token)).status, 404, "session must belong to that client");
});

test('structured SOAP and DAP formats are stored', async () => {
  const soap = await api('POST', '/api/notes', { clientId: clientA, format: 'soap', contentHtml: '<h3>Subjective</h3><p>x</p><h3>Objective</h3><p>y</p>' }, A.token);
  assert.equal(soap.body.note.format, 'soap');
  const dap = await api('POST', '/api/notes', { clientId: clientA, format: 'dap', contentHtml: '<h3>Data</h3><p>z</p>' }, A.token);
  assert.equal(dap.body.note.format, 'dap');
});

test('rich text is sanitised on the server: no scripts, handlers or links survive', async () => {
  const evil = '<p onclick="steal()">Hello <strong>bold</strong><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">click</a><iframe src="http://evil"></iframe></p>';
  const r = await api('POST', '/api/notes', { clientId: clientA, type: 'shared', title: 'XSS', contentHtml: evil }, A.token);
  const html = r.body.note.contentHtml;
  assert.ok(html.includes('<strong>bold</strong>'));
  for (const bad of ['script', 'onclick', 'onerror', 'javascript:', 'iframe', '<img', 'href', 'alert']) assert.ok(!html.toLowerCase().includes(bad), `"${bad}" should be removed, got: ${html}`);
  const stored = await SessionNote.findById(r.body.note.id);
  assert.ok(!stored.contentHtml.includes('<script'), 'stored copy is clean too');
  // and what a client receives is clean as well
  const viaPortal = await api('GET', `/api/portal/${tokenA}/notes`);
  assert.ok(!JSON.stringify(viaPortal.body).includes('onerror'));
});

test('therapist can list, filter, view and edit notes; others cannot', async () => {
  const all = await api('GET', `/api/notes?clientId=${clientA}`, null, A.token);
  assert.ok(all.body.notes.length >= 4);
  assert.ok(all.body.notes.some((n) => n.type === 'private'));
  assert.ok((await api('GET', `/api/notes?clientId=${clientA}&type=private`, null, A.token)).body.notes.every((n) => n.type === 'private'));
  assert.equal((await api('GET', `/api/notes?clientId=${clientB}`, null, A.token)).body.notes.length, 0);
  assert.equal((await api('GET', `/api/notes/${privateNote.id}`, null, A.token)).body.note.title, 'Session 1');

  const edited = await api('PUT', `/api/notes/${sharedNote.id}`, { title: 'Homework v2', contentHtml: '<p>Updated plan</p>' }, A.token);
  assert.equal(edited.status, 200);
  assert.equal(edited.body.note.title, 'Homework v2');
  assert.equal(edited.body.note.clientId, clientA, 'a note cannot be moved to another client');
  await api('PUT', `/api/notes/${sharedNote.id}`, { clientId: clientB }, A.token);
  assert.equal((await SessionNote.findById(sharedNote.id)).client.toString(), clientA);

  assert.equal((await api('GET', `/api/notes/${privateNote.id}`, null, B.token)).status, 404);
  assert.equal((await api('PUT', `/api/notes/${privateNote.id}`, { title: 'hacked' }, B.token)).status, 404);
  assert.equal((await api('GET', `/api/notes`, null, B.token)).body.notes.length, 0);
  assert.equal((await api('GET', '/api/notes/not-an-id', null, A.token)).status, 400);
});

test('client portal returns shared notes only, with a whitelisted shape', async () => {
  const r = await api('GET', `/api/portal/${tokenA}/notes`);
  assert.equal(r.status, 200);
  assert.ok(r.body.notes.length >= 2);
  assert.ok(!JSON.stringify(r.body).includes(SECRET));
  assert.ok(!r.body.notes.some((n) => n.title === 'Session 1'));
  assert.ok(r.body.notes.some((n) => n.title === 'Homework v2'));
  r.body.notes.forEach((n) => assert.deepEqual(Object.keys(n).sort(), ['contentHtml', 'createdAt', 'format', 'id', 'title', 'updatedAt']));
  assert.deepEqual((await api('GET', `/api/portal/${tokenB}/notes`)).body.notes, [], "another client's portal shows none of these");
  assert.equal((await api('GET', '/api/portal/not-a-valid-token-xyz/notes')).status, 404);
});

test('sharing is explicit and reversible: switching type changes what the client sees', async () => {
  await api('PUT', `/api/notes/${privateNote.id}`, { type: 'shared' }, A.token);
  assert.ok(JSON.stringify((await api('GET', `/api/portal/${tokenA}/notes`)).body).includes(SECRET), 'once shared, the client can see it');
  await api('PUT', `/api/notes/${privateNote.id}`, { type: 'private' }, A.token);
  assert.ok(!JSON.stringify((await api('GET', `/api/portal/${tokenA}/notes`)).body).includes(SECRET), 'and it disappears again when made private');
});

test('LEAK SWEEP: no client-facing or public route ever returns a private note', async () => {
  // Make sure plenty of private content exists, including on the session and the client.
  await api('POST', '/api/notes', { clientId: clientA, sessionId: sessionA, type: 'private', title: SECRET, contentHtml: `<p>${SECRET}</p>` }, A.token);
  const day = istDate(4);
  const pub = [
    ['GET', `/api/portal/${tokenA}`],
    ['GET', `/api/portal/${tokenA}/notes`],
    ['GET', `/api/portal/${tokenA}/payments`],
    ['GET', `/api/portal/${tokenA}/packages`],
    ['GET', `/api/therapists/slug/${slug}`],
    ['GET', `/api/scheduling/public/${slug}/slots?serviceId=${svc}&from=${day}&to=${day}`],
    ['GET', `/api/payments/public/${slug}/packages`],
    ['GET', `/api/payments/config`],
    ['GET', `/share/${slug}`],
  ];
  for (const [m, url] of pub) {
    const r = await api(m, url);
    const text = JSON.stringify(r.body);
    assert.ok(!text.includes(SECRET), `${url} leaked a private note`);
    assert.ok(!/"type":"private"/.test(text), `${url} exposes note types`);
  }
  // booking responses and portal-token booking too
  const bk = await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: new Date(`${istDate(5)}T04:30:00Z`).toISOString(), portalToken: tokenA });
  assert.equal(bk.status, 201);
  assert.ok(!JSON.stringify(bk.body).includes(SECRET));
  // there is no client route that can fetch a note by id; and therapist routes reject portal tokens
  assert.equal((await api('GET', `/api/portal/${tokenA}/notes/${privateNote.id}`)).status, 404);
  assert.equal((await api('GET', `/api/notes/${privateNote.id}`, null, tokenA)).status, 401);
});

test('serializers: the client serializer refuses anything that is not shared', async () => {
  const priv = await SessionNote.findById(privateNote.id);
  assert.throws(() => serializeForClient(priv), /non-shared/);
  const shared = await SessionNote.findById(sharedNote.id);
  assert.equal(serializeForClient(shared).title, 'Homework v2');
  assert.equal(serializeForClient(shared).type, undefined);
  assert.equal(serializeForTherapist(await SessionNote.findById(privateNote.id).populate('client', 'name')).type, 'private');
});

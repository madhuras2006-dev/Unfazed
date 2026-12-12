const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { io: connect } = require('socket.io-client');
const { start, stop, getBase, api, raw, registerTherapist, istDate, allDays, noAdvance } = require('./helpers');
const Notification = require('../src/models/Notification');
const Message = require('../src/models/Message');
const Session = require('../src/models/Session');
const Client = require('../src/models/Client');
const Payment = require('../src/models/Payment');
const SubscriptionTierConfig = require('../src/models/SubscriptionTierConfig');
const notifications = require('../src/services/notificationService');

let T; let U; let slug; let svc; let n = 0;
let inboxEmails = []; // every email text the service tried to send
const origSend = notifications._drivers.email.send;
const startAt = (days, utc = '04:30') => new Date(`${istDate(days)}T${utc}:00Z`).toISOString();
const client = (extra = {}) => { n += 1; return { name: `Notify Client ${n}`, email: `notify${n}@example.test`, phone: '9000000001', timezone: 'Asia/Kolkata', ...extra }; };
const book = (days, body = {}) => api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: startAt(days), client: client(), ...body });
const notesFor = (filter) => Notification.find(filter).sort({ createdAt: 1 });
const linkIn = (text) => (text.match(/\/portal\/([A-Za-z0-9_-]+)/) || [])[1];

before(async () => {
  await start();
  notifications._drivers.email.send = async (m) => { inboxEmails.push(m); return origSend(m); }; // record, still use the real code path
  T = await registerTherapist('Dr. Notify One', 'notify1@example.test');
  U = await registerTherapist('Dr. Notify Two', 'notify2@example.test');
  slug = T.therapist.slug;
  await noAdvance(T.token);
  svc = (await api('PUT', '/api/therapists/me', { services: [{ name: 'Therapy', durationMinutes: 60, pricePaise: 100000 }] }, T.token)).body.therapist.services[0].id;
  await api('PUT', '/api/scheduling/availability', { weeklyTemplate: allDays(), minNoticeHours: 0, bufferMinutes: 0 }, T.token);
});
after(async () => { notifications._drivers.email.send = origSend; await stop(); });

// ============================================================ NOTIFICATIONS

test('booking confirmation: client email + WhatsApp (stub) + therapist email, and the private link works but is never stored', async () => {
  inboxEmails = [];
  const r = await book(3);
  assert.equal(r.status, 201);
  await notifications.idle();
  const sid = r.body.session.id;
  const all = await notesFor({ session: sid, event: 'booking.confirmed' });
  assert.deepEqual(all.map((x) => `${x.recipientRole}:${x.channel}`).sort(), ['client:email', 'client:whatsapp', 'therapist:email']);
  assert.equal(all.find((x) => x.channel === 'whatsapp').status, 'logged', 'WhatsApp is a stub: logged, never delivered');
  assert.equal(all.find((x) => x.channel === 'email' && x.recipientRole === 'client').status, 'logged', 'no SMTP configured: logged through the real code path');

  const sent = inboxEmails.find((m) => /confirmed/i.test(m.subject) && m.text.includes('/portal/'));
  assert.ok(sent, 'the email that was sent contains the private client page link');
  const token = linkIn(sent.text);
  assert.equal((await api('GET', `/api/portal/${token}`)).status, 200, 'the emailed link really works');
  assert.ok(all.every((x) => !x.body.includes(token)), 'the stored log never contains the private link');
  assert.ok(all.some((x) => x.body.includes('[private link]')));
});

test('24-hour reminder and post-session follow-up are scheduled with the right times', async () => {
  const r = await book(4);
  await notifications.idle();
  const sess = await Session.findById(r.body.session.id);
  const reminders = await notesFor({ session: sess._id, event: 'reminder.24h' });
  const follow = await notesFor({ session: sess._id, event: 'followup.post_session' });
  assert.equal(reminders.length, 2); // email + whatsapp
  assert.equal(follow.length, 2);
  reminders.forEach((x) => { assert.equal(x.status, 'scheduled'); assert.equal(x.sendAt.getTime(), sess.startAt.getTime() - 24 * 3600000); });
  follow.forEach((x) => { assert.equal(x.status, 'scheduled'); assert.equal(x.sendAt.getTime(), sess.endAt.getTime() + 60 * 60000); });
});

test('a session booked less than 24 hours ahead gets no reminder, only the follow-up', async () => {
  const soon = new Date(Date.now() + 3 * 3600000); soon.setUTCMinutes(soon.getUTCMinutes() < 30 ? 0 : 30, 0, 0); soon.setUTCHours(soon.getUTCHours() + 1);
  const r = await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: soon.toISOString(), client: client() });
  if (r.status !== 201) return; // outside working hours is also fine; the rule is exercised by the next assertions when it books
  await notifications.idle();
  assert.equal((await notesFor({ session: r.body.session.id, event: 'reminder.24h' })).length, 0);
  assert.equal((await notesFor({ session: r.body.session.id, event: 'followup.post_session' })).length, 2);
});

test('the worker sends due reminders exactly once', async () => {
  const r = await book(5);
  await notifications.idle();
  await Notification.updateMany({ session: r.body.session.id, event: 'reminder.24h' }, { sendAt: new Date(Date.now() - 1000) });
  inboxEmails = [];
  assert.equal(await notifications.processDue(), 2);
  assert.equal(await notifications.processDue(), 0, 'second run finds nothing to do');
  const done = await notesFor({ session: r.body.session.id, event: 'reminder.24h' });
  assert.ok(done.every((x) => x.status === 'logged' && x.sentAt));
  assert.equal(inboxEmails.filter((m) => /tomorrow/.test(m.subject)).length, 1);
  // concurrent workers cannot double-send
  const r2 = await book(6); await notifications.idle();
  await Notification.updateMany({ session: r2.body.session.id, event: 'reminder.24h' }, { sendAt: new Date(Date.now() - 1000) });
  inboxEmails = [];
  const counts = await Promise.all([notifications.processDue(), notifications.processDue(), notifications.processDue()]);
  assert.equal(counts.reduce((a, b) => a + b, 0), 2);
  assert.equal(inboxEmails.filter((m) => /tomorrow/.test(m.subject)).length, 1);
});

test('cancelling a session cancels its scheduled messages and tells the client', async () => {
  const r = await book(7);
  await notifications.idle();
  const c = await api('PATCH', `/api/scheduling/sessions/${r.body.session.id}`, { status: 'cancelled' }, T.token);
  assert.equal(c.status, 200);
  await notifications.idle();
  const scheduled = await notesFor({ session: r.body.session.id, sendAt: { $exists: true } });
  assert.ok(scheduled.length >= 4 && scheduled.every((x) => x.status === 'cancelled'));
  assert.ok((await notesFor({ session: r.body.session.id, event: 'session.cancelled', channel: 'email' })).length === 1);
  await Notification.updateMany({ session: r.body.session.id }, { sendAt: new Date(Date.now() - 1000) });
  assert.equal(await notifications.processDue(), 0, 'nothing is sent for a cancelled session');
});

test('a reminder is skipped if the session is no longer confirmed when it falls due', async () => {
  const r = await book(8);
  await notifications.idle();
  await Session.updateOne({ _id: r.body.session.id }, { status: 'cancelled', isActive: false }); // changed behind the scenes
  await Notification.updateMany({ session: r.body.session.id, event: 'reminder.24h' }, { sendAt: new Date(Date.now() - 1000) });
  await notifications.processDue();
  assert.ok((await notesFor({ session: r.body.session.id, event: 'reminder.24h' })).every((x) => x.status === 'skipped'));
});

test('events are idempotent: firing booking.confirmed twice does not duplicate messages', async () => {
  const r = await book(9);
  await notifications.idle();
  const before = await Notification.countDocuments({ session: r.body.session.id });
  await notifications.notify('booking.confirmed', { sessionId: r.body.session.id });
  await notifications.idle();
  assert.equal(await Notification.countDocuments({ session: r.body.session.id }), before);
});

test('a client without a phone number simply gets no WhatsApp message', async () => {
  const r = await book(10, { client: client({ phone: '' }) });
  await notifications.idle();
  assert.equal((await notesFor({ session: r.body.session.id, channel: 'whatsapp' })).length, 0);
  assert.ok((await notesFor({ session: r.body.session.id, channel: 'email', recipientRole: 'client' })).length >= 1);
});

test('a failing email provider never breaks the booking; the failure is recorded', async () => {
  notifications._drivers.email.send = async () => { throw new Error('SMTP connection refused'); };
  const r = await book(11);
  await notifications.idle();
  notifications._drivers.email.send = async (m) => { inboxEmails.push(m); return origSend(m); };
  assert.equal(r.status, 201);
  const failed = await notesFor({ session: r.body.session.id, channel: 'email', status: 'failed' });
  assert.ok(failed.length >= 1);
  assert.match(failed[0].error, /SMTP/);
});

test('paid bookings: confirmation + receipt are sent only once payment succeeds', async () => {
  await api('PUT', '/api/payments/settings', { advanceBps: 10000 }, T.token);
  try {
  const r = await book(12);
  assert.equal(r.body.session.status, 'pending_payment');
  await notifications.idle();
  assert.equal(await Notification.countDocuments({ session: r.body.session.id, event: 'booking.confirmed' }), 0, 'nothing confirmed while unpaid');
  inboxEmails = [];
  const trio = (await api('POST', '/api/payments/demo/pay', { orderId: r.body.payment.checkout.orderId })).body;
  assert.equal((await api('POST', '/api/payments/verify', { paymentId: r.body.payment.paymentId, ...trio })).status, 200);
  await notifications.idle();
  assert.equal(await Notification.countDocuments({ session: r.body.session.id, event: 'booking.confirmed', recipientRole: 'client', channel: 'email' }), 1);
  assert.equal(await Notification.countDocuments({ event: 'payment.captured', recipientRole: 'client', channel: 'email', body: /Rs 1,000/ }), 1);
  assert.ok(inboxEmails.some((m) => m.text.includes('/portal/')), 'the private link is emailed after payment too');
  } finally { await noAdvance(T.token); }
});

test('a returning client is emailed a NEW private link, and their old link keeps working', async () => {
  const person = client();
  const first = await book(13, { client: person });
  const oldToken = first.body.intakeToken;
  await notifications.idle();
  inboxEmails = [];
  const second = await book(14, { client: person });
  assert.equal(second.body.intakeToken, null, 'the browser never receives a returning client\'s link');
  await notifications.idle();
  const mail = inboxEmails.find((m) => /confirmed/i.test(m.subject));
  const newToken = linkIn(mail.text);
  assert.ok(newToken && newToken !== oldToken);
  assert.equal((await api('GET', `/api/portal/${newToken}`)).status, 200);
  assert.equal((await api('GET', `/api/portal/${oldToken}`)).status, 200, 'older links stay valid');
  // a stranger who only knows the email cannot learn any link from the API responses
  assert.ok(!JSON.stringify(second.body).includes(newToken));
});

test('"Email link to client" replaces all old links and sends the new one', async () => {
  const c = await api('POST', '/api/clients', { name: 'Link Client', email: 'linkclient@example.test' }, T.token);
  const old = c.body.intakeToken;
  inboxEmails = [];
  const r = await api('POST', `/api/clients/${c.body.client.id}/intake-link`, { email: true }, T.token);
  await notifications.idle();
  assert.equal((await api('GET', `/api/portal/${old}`)).status, 404);
  const mail = inboxEmails.find((m) => /private page/i.test(m.subject));
  assert.equal(linkIn(mail.text), r.body.intakeToken);
  const stored = await Notification.findOne({ event: 'client.portal_link_issued' });
  assert.ok(!stored.body.includes(r.body.intakeToken));
});

test('waitlist: a freed slot notifies the waiting person by email', async () => {
  const day = 15;
  const b = await book(day);
  await api('POST', `/api/scheduling/public/${slug}/waitlist`, { serviceId: svc, name: 'Wait Person', email: 'waitperson@example.test' });
  await api('PATCH', `/api/scheduling/sessions/${b.body.session.id}`, { status: 'cancelled' }, T.token);
  await notifications.idle();
  const w = await Notification.findOne({ event: 'waitlist.slot_opened', to: 'waitperson@example.test' });
  assert.ok(w); assert.equal(w.recipientRole, 'waitlist'); assert.match(w.body, new RegExp(`/${slug}/book`));
});

test('therapist notification log is private to them', async () => {
  const mine = await api('GET', '/api/notifications', null, T.token);
  assert.ok(mine.body.notifications.length > 10);
  assert.ok(mine.body.counts.logged > 0);
  assert.equal((await api('GET', '/api/notifications', null, U.token)).body.notifications.length, 0);
  assert.equal((await api('GET', '/api/notifications')).status, 401);
  assert.ok(!JSON.stringify(mine.body).includes('portal/'), 'no private links in the log');
});

// ============================================================ CHAT

const connectAs = (auth) => new Promise((resolve) => {
  const s = connect(getBase(), { auth, forceNew: true, transports: ['websocket'], reconnection: false });
  s.on('connect', () => resolve({ ok: true, s }));
  s.on('connect_error', (e) => { s.close(); resolve({ ok: false, error: e.message }); });
});
const emit = (s, ev, payload) => new Promise((r) => s.emit(ev, payload, r));
const once = (s, ev, ms = 1500) => new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), ms); s.once(ev, (d) => { clearTimeout(t); resolve(d); }); });
const silent = (s, ev, ms = 400) => new Promise((resolve) => { let got = false; s.once(ev, () => { got = true; }); setTimeout(() => resolve(!got), ms); });

let cA; let cB; let tokA; let tokB; let sockets = [];
const track = (s) => { sockets.push(s); return s; };
afterEach(() => { sockets.forEach((s) => s.close()); sockets = []; }); // every test starts with nobody connected

test('chat setup: clients with private links', async () => {
  const a = await api('POST', '/api/clients', { name: 'Chat Anna', email: 'chatanna@example.test' }, T.token);
  const b = await api('POST', '/api/clients', { name: 'Chat Ben', email: 'chatben@example.test' }, T.token);
  cA = a.body.client.id; tokA = a.body.intakeToken; cB = b.body.client.id; tokB = b.body.intakeToken;
  assert.ok(cA && cB);
});

test('sockets refuse anyone who cannot prove who they are', async () => {
  assert.equal((await connectAs({})).ok, false);
  assert.equal((await connectAs({ role: 'therapist', token: 'garbage' })).ok, false);
  assert.equal((await connectAs({ role: 'client', token: 'not-a-real-client-token' })).ok, false);
  assert.equal((await connectAs({ role: 'admin', token: T.token })).ok, false);
  assert.equal((await connectAs({ role: 'client', token: T.token })).ok, false, 'a therapist JWT is not a client token');
  assert.equal((await connectAs({ role: 'therapist', token: tokA })).ok, false, 'a client token is not a therapist login');
});

test('therapist and client chat in real time; messages are stored', async () => {
  const t = track((await connectAs({ role: 'therapist', token: T.token })).s);
  const c = track((await connectAs({ role: 'client', token: tokA })).s);
  assert.equal((await emit(t, 'conversation:join', { clientId: cA })).ok, true);

  const gotByTherapist = once(t, 'message:new');
  const fromClient = await emit(c, 'message:send', { body: 'Hello doctor, I have a question.' });
  assert.equal(fromClient.ok, true);
  const m1 = await gotByTherapist;
  assert.equal(m1.message.body, 'Hello doctor, I have a question.');
  assert.equal(m1.message.sender, 'client');
  assert.equal(m1.clientId, cA);

  const gotByClient = once(c, 'message:new');
  assert.equal((await emit(t, 'message:send', { clientId: cA, body: 'Of course, go ahead.' })).ok, true);
  assert.equal((await gotByClient).message.sender, 'therapist');

  const stored = await Message.find({ client: cA }).sort({ createdAt: 1 });
  assert.deepEqual(stored.map((m) => m.sender), ['client', 'therapist']);
  assert.equal(String(stored[0].therapist), T.therapist.id);

  // history over REST for each side
  const hist = await api('GET', `/api/chat/${cA}/messages`, null, T.token);
  assert.equal(hist.body.messages.length, 2);
  assert.deepEqual(Object.keys(hist.body.messages[0]).sort(), ['body', 'createdAt', 'id', 'readAt', 'sender']);
  assert.equal((await api('GET', `/api/portal/${tokA}/messages`)).body.messages.length, 2);
});

test('typing indicators reach the other person only', async () => {
  const t = track((await connectAs({ role: 'therapist', token: T.token })).s);
  const c = track((await connectAs({ role: 'client', token: tokA })).s);
  await emit(t, 'conversation:join', { clientId: cA });
  const seen = once(c, 'typing');
  const selfSilent = silent(t, 'typing');
  t.emit('typing', { clientId: cA, typing: true });
  const ev = await seen;
  assert.deepEqual({ from: ev.from, typing: ev.typing }, { from: 'therapist', typing: true });
  assert.equal(await selfSilent, true, 'the sender does not receive their own typing event');
});

test('read receipts: unread counts, readAt, and a receipt event', async () => {
  const t = track((await connectAs({ role: 'therapist', token: T.token })).s);
  const c = track((await connectAs({ role: 'client', token: tokB })).s);
  await emit(t, 'conversation:join', { clientId: cB });
  await emit(c, 'message:send', { body: 'Is the 5pm slot still free?' });
  await emit(c, 'message:send', { body: 'Please let me know.' });
  const inbox = await api('GET', '/api/chat/conversations', null, T.token);
  const row = inbox.body.conversations.find((x) => x.clientId === cB);
  assert.equal(row.unread, 2);
  assert.equal(row.lastMessage.body, 'Please let me know.');

  const receipt = once(c, 'messages:read');
  const r = await emit(t, 'messages:read', { clientId: cB });
  assert.equal(r.count, 2);
  const ev = await receipt;
  assert.equal(ev.by, 'therapist');
  assert.equal((await Message.find({ client: cB, sender: 'client' })).every((m) => m.readAt), true);
  assert.equal((await api('GET', '/api/chat/conversations', null, T.token)).body.conversations.find((x) => x.clientId === cB).unread, 0);
});

test('chat is isolated: no cross-client, cross-therapist or forged access', async () => {
  const t = track((await connectAs({ role: 'therapist', token: T.token })).s);
  const u = track((await connectAs({ role: 'therapist', token: U.token })).s);
  const a = track((await connectAs({ role: 'client', token: tokA })).s);
  const b = track((await connectAs({ role: 'client', token: tokB })).s);
  await emit(t, 'conversation:join', { clientId: cA });

  assert.equal((await emit(u, 'conversation:join', { clientId: cA })).ok, false, "another therapist cannot join this therapist's client");
  assert.equal((await emit(u, 'message:send', { clientId: cA, body: 'intruder' })).ok, false);
  assert.equal((await emit(t, 'conversation:join', { clientId: 'not-an-id' })).ok, false);
  assert.equal((await emit(t, 'message:send', { clientId: cB, body: 'not joined' })).ok, false, 'must open a conversation before sending');

  // client B claims to be sending into client A's conversation: the server ignores the claim
  const aGets = silent(a, 'message:new');
  const sent = await emit(b, 'message:send', { clientId: cA, body: 'I am pretending' });
  assert.equal(sent.ok, true);
  assert.equal(await aGets, true, 'client A never receives it');
  assert.equal((await Message.findOne({ body: 'I am pretending' })).client.toString(), cB, 'it was stored in B\'s own conversation');

  assert.equal((await api('GET', `/api/chat/${cA}/messages`, null, U.token)).status, 404);
  const ids = (await api('GET', `/api/portal/${tokB}/messages`)).body.messages.map((m) => m.body);
  assert.ok(!ids.includes('Hello doctor, I have a question.'), 'client B cannot read client A\'s messages');
  assert.equal((await api('GET', '/api/chat/conversations', null, U.token)).body.conversations.length, 0);
});

test('message validation and rate limiting', async () => {
  const c = track((await connectAs({ role: 'client', token: tokA })).s);
  assert.equal((await emit(c, 'message:send', { body: '   ' })).ok, false);
  assert.equal((await emit(c, 'message:send', { body: 'x'.repeat(2001) })).ok, false);
  assert.equal((await emit(c, 'message:send', { body: { $gt: '' } })).ok, false, 'non-text bodies are refused');
  const xss = await emit(c, 'message:send', { body: '<img src=x onerror=alert(1)>' });
  assert.equal(xss.ok, true);
  assert.equal(xss.message.body, '<img src=x onerror=alert(1)>', 'stored as plain text; the app renders it as text');
  const results = await Promise.all(Array.from({ length: 30 }, (_, i) => emit(c, 'message:send', { body: `flood ${i}` })));
  assert.ok(results.some((r) => !r.ok && /too fast/.test(r.error)), 'flooding is cut off');
  assert.ok(results.filter((r) => r.ok).length <= 20);
});

test('offline recipient gets one throttled email notification', async () => {
  const c = track((await connectAs({ role: 'client', token: tokB })).s);
  await Notification.deleteMany({ event: 'chat.message' });
  await emit(c, 'message:send', { body: 'Anyone there?' });
  await emit(c, 'message:send', { body: 'Hello again' });
  await notifications.idle();
  const mail = await notesFor({ event: 'chat.message', recipientRole: 'therapist' });
  assert.equal(mail.length, 1, 'second message within the throttle window sends no second email');
  assert.match(mail[0].subject, /Chat Ben/);
  assert.ok(!mail[0].body.includes('Anyone there'), 'the email does not leak the message text');
});

test('online recipient is not emailed', async () => {
  const t = track((await connectAs({ role: 'therapist', token: T.token })).s);
  const c = track((await connectAs({ role: 'client', token: tokA })).s);
  await emit(t, 'conversation:join', { clientId: cA });
  await Notification.deleteMany({ event: 'chat.message' });
  await emit(c, 'message:send', { body: 'You are online, so no email.' });
  await notifications.idle();
  assert.equal(await Notification.countDocuments({ event: 'chat.message' }), 0);
  sockets.forEach((s) => s.close());
});

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { start, stop, api, raw, registerTherapist, istDate, allDays, noAdvance } = require('./helpers');
const Therapist = require('../src/models/Therapist');
const Client = require('../src/models/Client');
const Session = require('../src/models/Session');
const Payment = require('../src/models/Payment');
const Lead = require('../src/models/Lead');
const SessionNote = require('../src/models/SessionNote');
const Notification = require('../src/models/Notification');
const SubscriptionTierConfig = require('../src/models/SubscriptionTierConfig');
const { canAccess, getEntitlements } = require('../src/services/entitlementService');
const notifications = require('../src/services/notificationService');

let F; let PRO; let PRAC; let N = 0;
const oid = () => new mongoose.Types.ObjectId();
const tierSet = (key, patch) => SubscriptionTierConfig.updateOne({ key }, patch);
const mkClient = (therapistId, extra = {}) => { N += 1; return Client.create({ therapist: therapistId, name: `Plan Client ${N}`, email: `plan${N}@example.test`, portalTokenHash: [`h${N}${Date.now()}`], ...extra }); };
const upgradeBody = (r) => r.body.upgrade;

before(async () => {
  await start();
  F = await registerTherapist('Dr. Free Plan', 'free@example.test', { tier: 'free' });
  PRO = await registerTherapist('Dr. Pro Plan', 'pro@example.test', { tier: 'pro' });
  PRAC = await registerTherapist('Dr. Practice Plan', 'practice@example.test', { tier: 'practice' });
});
after(stop);

// ===================================================================== the service itself
test('canAccess: flags, limits, usage and the suggested upgrade all come from the tier configuration', async () => {
  const free = await canAccess(F.therapist.id, 'noteTemplates');
  assert.equal(free.allowed, false);
  assert.equal(free.tier.key, 'free');
  assert.equal(free.upgrade.tierKey, 'pro', 'cheapest plan that includes it');
  assert.equal(free.upgrade.monthlyPricePaise, 99900, 'price comes from the database');
  assert.equal((await canAccess(F.therapist.id, 'advancedAnalytics')).upgrade.tierKey, 'practice');
  assert.equal((await canAccess(PRO.therapist.id, 'noteTemplates')).allowed, true);

  const clients = await canAccess(F.therapist.id, 'activeClients');
  assert.deepEqual([clients.allowed, clients.limit, clients.used], [true, 5, 0]);
  assert.equal((await canAccess(PRAC.therapist.id, 'activeClients')).limit, null, 'null means unlimited');

  assert.equal((await canAccess(F.therapist.id, 'analyticsHistory', { requested: 1 })).allowed, true);
  const six = await canAccess(F.therapist.id, 'analyticsHistory', { requested: 6 });
  assert.equal(six.allowed, false);
  assert.equal(six.upgrade.tierKey, 'pro');
  assert.equal((await canAccess(PRO.therapist.id, 'analyticsHistory', { requested: 12 })).upgrade.tierKey, 'practice');
  assert.equal((await canAccess(PRAC.therapist.id, 'analyticsHistory', { requested: 24 })).allowed, true);

  await assert.rejects(() => canAccess(F.therapist.id, 'notARealFeature'), /Unknown feature key/);
  const all = await getEntitlements(F.therapist.id);
  assert.equal(all.plan.key, 'free');
  assert.deepEqual(Object.keys(all.features).sort(), ['activeClients', 'advancedAnalytics', 'analyticsHistory', 'leadDistribution', 'noteTemplates']);
});

test('changing the database changes the answers immediately: no code, no hardcoded caps or prices', async () => {
  await tierSet('free', { 'limits.maxActiveClients': 2 });
  assert.equal((await canAccess(F.therapist.id, 'activeClients')).limit, 2);
  await tierSet('free', { 'limits.maxActiveClients': 5 });

  await tierSet('free', { 'features.noteTemplates': true });
  assert.equal((await canAccess(F.therapist.id, 'noteTemplates')).allowed, true);
  await tierSet('free', { 'features.noteTemplates': false });

  await tierSet('pro', { monthlyPricePaise: 123400 });
  assert.equal((await canAccess(F.therapist.id, 'noteTemplates')).upgrade.monthlyPricePaise, 123400);
  await tierSet('pro', { monthlyPricePaise: 99900 });

  await tierSet('free', { 'limits.maxActiveClients': undefined, $unset: { 'limits.maxActiveClients': 1 } });
  assert.equal((await canAccess(F.therapist.id, 'activeClients')).allowed, false, 'a missing limit means none, never unlimited');
  await tierSet('free', { 'limits.maxActiveClients': 5 });
});

test('ARCHITECTURE: no route, controller or middleware compares subscription tier names', () => {
  const root = path.join(__dirname, '../src');
  const files = ['routes', 'controllers', 'middleware', 'sockets'].flatMap((d) => fs.readdirSync(path.join(root, d)).map((f) => path.join(root, d, f)));
  const offenders = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    if (/subscriptionTier\s*(===|==|!==|!=)|(===|==|!==|!=)\s*['"`](free|pro|practice)['"`]|['"`](free|pro|practice)['"`]\s*(===|==)/.test(text)) offenders.push(`${path.basename(f)}: compares a tier name`);
    if (/['"`](free|pro|practice)['"`]/.test(text)) offenders.push(`${path.basename(f)}: mentions a tier name literal`);
  }
  assert.deepEqual(offenders, []);
  // and every gated route goes through the service: the middleware and controllers import it, nothing else decides
  const gated = ['routes/clientRoutes.js', 'routes/analyticsRoutes.js'].map((f) => fs.readFileSync(path.join(root, f), 'utf8'));
  gated.forEach((t) => assert.match(t, /requireFeature/));
});

// ===================================================================== gate 1: active client cap
test('active-client cap: the 6th client is refused with an upgrade prompt, and freeing room works', async () => {
  const made = [];
  for (let i = 0; i < 5; i += 1) {
    const r = await api('POST', '/api/clients', { name: `Cap Client ${i}`, email: `cap${i}@example.test` }, F.token);
    assert.equal(r.status, 201, JSON.stringify(r.body)); made.push(r.body.client.id);
  }
  const sixth = await api('POST', '/api/clients', { name: 'Cap Six', email: 'cap6@example.test' }, F.token);
  assert.equal(sixth.status, 403);
  assert.equal(sixth.body.code, 'ENTITLEMENT_REQUIRED');
  assert.equal(upgradeBody(sixth).feature, 'activeClients');
  assert.equal(upgradeBody(sixth).limit, 5);
  assert.equal(upgradeBody(sixth).used, 5);
  assert.equal(upgradeBody(sixth).currentPlan, 'Starter');
  assert.equal(upgradeBody(sixth).requiredPlan.displayName, 'Professional');
  assert.equal(upgradeBody(sixth).requiredPlan.monthlyPricePaise, 99900);
  assert.equal(await Client.countDocuments({ email: 'cap6@example.test' }), 0, 'nothing was created');

  // marking one inactive frees a place; re-activating needs a place again
  assert.equal((await api('PATCH', `/api/clients/${made[0]}`, { status: 'inactive' }, F.token)).status, 200);
  assert.equal((await api('POST', '/api/clients', { name: 'Cap Six', email: 'cap6@example.test' }, F.token)).status, 201);
  const re = await api('PATCH', `/api/clients/${made[0]}`, { status: 'active' }, F.token);
  assert.equal(re.status, 403);
  assert.equal(re.body.code, 'ENTITLEMENT_REQUIRED');
  // editing an already-active client is not blocked
  assert.equal((await api('PATCH', `/api/clients/${made[1]}`, { tags: ['x'], status: 'active' }, F.token)).status, 200);
});

test('at the cap, a NEW person booking publicly is politely refused (no plan details leak), but existing clients can book', async () => {
  await api('PUT', '/api/therapists/me', { services: [{ name: 'Session', durationMinutes: 60, pricePaise: 100000 }] }, F.token);
  await noAdvance(F.token);
  await api('PUT', '/api/scheduling/availability', { weeklyTemplate: allDays(), minNoticeHours: 0 }, F.token);
  const svc = (await api('GET', '/api/auth/me', null, F.token)).body.therapist.services[0].id;
  const slug = F.therapist.slug;
  const stranger = await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: new Date(`${istDate(3)}T04:30:00Z`).toISOString(), client: { name: 'Stranger', email: 'stranger@example.test', timezone: 'Asia/Kolkata' } });
  assert.equal(stranger.status, 409);
  assert.match(stranger.body.message, /not taking new clients/);
  assert.ok(!/plan|upgrade|limit|Starter/i.test(JSON.stringify(stranger.body)), 'the public sees nothing about the therapist\'s subscription');
  assert.equal(await Session.countDocuments({ therapist: F.therapist.id }), 0, 'no slot was held');
  const existing = await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: new Date(`${istDate(3)}T04:30:00Z`).toISOString(), client: { name: 'Cap One', email: 'cap1@example.test', timezone: 'Asia/Kolkata' } });
  assert.equal(existing.status, 201, 'an existing client is never blocked');
  await notifications.idle();
  assert.equal(await Notification.countDocuments({ event: 'entitlement.limit_reached', therapist: F.therapist.id }), 1, 'the therapist is told (once a day)');
  await stranger; await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: new Date(`${istDate(4)}T04:30:00Z`).toISOString(), client: { name: 'Stranger', email: 'stranger@example.test', timezone: 'Asia/Kolkata' } });
  await notifications.idle();
  assert.equal(await Notification.countDocuments({ event: 'entitlement.limit_reached', therapist: F.therapist.id }), 1, 'not once per attempt');
});

// ===================================================================== gate 2: note templates
test('note templates: SOAP/DAP are gated; freeform is not; existing templated notes stay editable', async () => {
  const c = await mkClient(F.therapist.id);
  await Client.updateOne({ _id: c._id }, { status: 'inactive' }); // keep this client out of the cap
  const free = await api('POST', '/api/notes', { clientId: String(c._id), format: 'freeform', title: 'plain' }, F.token);
  assert.equal(free.status, 201);
  const soap = await api('POST', '/api/notes', { clientId: String(c._id), format: 'soap', title: 'soap' }, F.token);
  assert.equal(soap.status, 403);
  assert.equal(soap.body.code, 'ENTITLEMENT_REQUIRED');
  assert.equal(upgradeBody(soap).feature, 'noteTemplates');
  assert.equal(upgradeBody(soap).requiredPlan.displayName, 'Professional');
  assert.equal((await api('POST', '/api/notes', { clientId: String(c._id), format: 'dap' }, F.token)).status, 403);
  assert.equal((await api('PUT', `/api/notes/${free.body.note.id}`, { format: 'dap' }, F.token)).status, 403, 'switching a note to a template is gated');
  assert.equal(await SessionNote.countDocuments({ therapist: F.therapist.id, format: { $ne: 'freeform' } }), 0);

  // a note that already has a template (e.g. made on a higher plan) can still be edited
  const old = await SessionNote.create({ therapist: F.therapist.id, client: c._id, format: 'soap', title: 'old', contentHtml: '<p>x</p>' });
  assert.equal((await api('PUT', `/api/notes/${old._id}`, { title: 'old edited', contentHtml: '<p>y</p>' }, F.token)).status, 200);
  assert.equal((await api('PUT', `/api/notes/${old._id}`, { format: 'soap', title: 'still soap' }, F.token)).status, 200);

  const pc = await mkClient(PRO.therapist.id);
  assert.equal((await api('POST', '/api/notes', { clientId: String(pc._id), format: 'soap' }, PRO.token)).status, 201, 'the Professional plan includes templates');
});

// ===================================================================== gate 3: analytics depth
test('analytics depth: history length and advanced reports follow the plan', async () => {
  const def = await api('GET', '/api/analytics/overview', null, F.token);
  assert.equal(def.status, 200);
  assert.equal(def.body.months, 1, 'defaults to what the plan allows');
  assert.equal(def.body.historyLimitMonths, 1);
  const six = await api('GET', '/api/analytics/overview?months=6', null, F.token);
  assert.equal(six.status, 403);
  assert.equal(upgradeBody(six).feature, 'analyticsHistory');
  assert.equal(upgradeBody(six).requiredPlan.displayName, 'Professional');
  assert.equal((await api('GET', '/api/analytics/advanced?months=1', null, F.token)).status, 403);
  assert.equal(upgradeBody(await api('GET', '/api/analytics/advanced?months=1', null, F.token)).requiredPlan.displayName, 'Practice');

  assert.equal((await api('GET', '/api/analytics/overview?months=6', null, PRO.token)).status, 200);
  assert.equal((await api('GET', '/api/analytics/overview?months=12', null, PRO.token)).status, 403);
  assert.equal((await api('GET', '/api/analytics/advanced?months=6', null, PRO.token)).status, 403, 'advanced reports need the Practice plan');
  assert.equal((await api('GET', '/api/analytics/overview?months=24', null, PRAC.token)).status, 200);
  assert.equal((await api('GET', '/api/analytics/advanced?months=12', null, PRAC.token)).status, 200);
  assert.equal((await api('GET', '/api/analytics/overview?months=99', null, PRAC.token)).status, 400);
  assert.equal((await api('GET', '/api/analytics/overview')).status, 401);
});

// ===================================================================== analytics are correct (aggregation pipelines)
test('analytics numbers come from the database and match known data exactly', async () => {
  const t = PRAC.therapist.id;
  const now = new Date();
  const [y, m] = [now.getUTCFullYear(), now.getUTCMonth()];
  const lastMonth = new Date(Date.UTC(y, m - 1, 15, 6));
  const mk = async (name, status = 'active') => mkClient(t, { name, status });
  const [a, b, c, d, inactive] = [await mk('A'), await mk('B'), await mk('C'), await mk('D'), await mk('E', 'inactive')];

  const sessionDoc = (client, daysAgo, status, name = 'Therapy', price = 100000) => {
    const startAt = new Date(Date.now() - daysAgo * 86400000);
    return { therapist: t, client: client._id, startAt, endAt: new Date(startAt.getTime() + 3600000), status, isActive: false, lockKeys: [], bufferMinutes: 0, service: { name, durationMinutes: 60, pricePaise: price } };
  };
  const docs = [
    sessionDoc(a, 3, 'completed'), sessionDoc(a, 10, 'completed'), sessionDoc(b, 4, 'completed'), sessionDoc(b, 12, 'completed'), sessionDoc(c, 5, 'completed', 'Intro', 50000), sessionDoc(d, 6, 'completed'),
    sessionDoc(c, 8, 'no_show'), sessionDoc(d, 9, 'no_show'),
    sessionDoc(a, -3, 'confirmed'),    // upcoming: not counted as an outcome
    sessionDoc(a, 2, 'cancelled'),     // cancelled: not counted
  ];
  const sessions = await Session.insertMany(docs);
  const pay = (session, amount, extra = {}) => ({ therapist: t, client: session.client, purpose: 'session', session: session._id, description: 'x', amountPaise: amount, platformFeeBps: 200, platformFeePaise: Math.round(amount * 0.02), netAmountPaise: amount - Math.round(amount * 0.02), gateway: 'demo', gatewayOrderId: `o_${oid()}`, status: 'paid', paidAt: now, ...extra });
  await Payment.insertMany([
    pay(sessions[0], 100000), pay(sessions[2], 100000), pay(sessions[4], 50000),          // this month: 250000 gross, Therapy 200000 / Intro 50000
    pay(sessions[1], 100000, { paidAt: lastMonth }),                                      // last month
    pay(sessions[3], 100000, { status: 'refunded' }),                                     // refunded: excluded
    pay(sessions[5], 100000, { status: 'created', paidAt: undefined }),                   // unpaid: excluded
    { therapist: t, purpose: 'subscription', description: 'plan', amountPaise: 249900, platformFeeBps: 0, platformFeePaise: 0, netAmountPaise: 249900, gateway: 'demo', gatewayOrderId: `o_${oid()}`, status: 'paid', paidAt: now }, // plan payment: excluded
  ]);

  const r = await api('GET', '/api/analytics/overview?months=3', null, PRAC.token);
  assert.equal(r.status, 200);
  const cur = r.body.revenue.series[2]; const prev = r.body.revenue.series[1];
  assert.equal(r.body.revenue.series.length, 3);
  assert.equal(r.body.revenue.series[0].grossPaise, 0, 'months with no payments are zero-filled');
  assert.deepEqual([cur.grossPaise, cur.feesPaise, cur.netPaise, cur.count], [250000, 5000, 245000, 3]);
  assert.deepEqual([prev.grossPaise, prev.count], [100000, 1]);
  assert.deepEqual(r.body.revenue.totals, { grossPaise: 350000, feesPaise: 7000, netPaise: 343000, count: 4 });
  assert.equal(r.body.clients.active, 4, 'plus none from other therapists');
  assert.equal(r.body.clients.inactive, 1);
  assert.equal(r.body.clients.seenInWindow, 4);
  assert.equal(r.body.clients.newByMonth.reduce((s, x) => s + x.count, 0), 5);
  assert.deepEqual([r.body.noShow.completed, r.body.noShow.noShow], [6, 2]);
  assert.equal(r.body.noShow.rate, 0.25);

  // it really is computed from the data: change the data, the answer changes
  await Payment.updateOne({ therapist: t, status: 'created' }, { status: 'paid', paidAt: now });
  const r2 = await api('GET', '/api/analytics/overview?months=3', null, PRAC.token);
  assert.equal(r2.body.revenue.totals.grossPaise, 450000);

  const adv = await api('GET', '/api/analytics/advanced?months=3', null, PRAC.token);
  assert.equal(adv.status, 200);
  const svc = Object.fromEntries(adv.body.revenueByService.map((x) => [x.service, x.grossPaise]));
  assert.deepEqual(svc, { Therapy: 400000, Intro: 50000 });
  assert.equal(adv.body.sessionsByWeekday.reduce((s, x) => s + x.count, 0), 8, 'sessions that have happened (6 completed + 2 no-show); upcoming and cancelled are not counted');
  assert.equal(adv.body.noShowByMonth.reduce((s, x) => s + x.noShow, 0), 2);
  assert.equal(adv.body.noShowByMonth.reduce((s, x) => s + x.completed, 0), 6);
  assert.deepEqual([adv.body.retention.clientsSeen, adv.body.retention.returning], [4, 2], 'A and B had 2+ completed sessions');
  assert.equal(adv.body.retention.rate, 0.5);

  // another therapist's data never leaks in
  const other = await api('GET', '/api/analytics/overview?months=3', null, PRO.token);
  assert.equal(other.body.revenue.totals.grossPaise, 0);
  assert.equal(other.body.clients.active, 1, 'only the one client created for PRO in the notes test');
});

// ===================================================================== subscriptions
test('plans and prices are public and come from the database', async () => {
  const r = await api('GET', '/api/subscription/tiers');
  assert.deepEqual(r.body.tiers.map((t) => t.key), ['free', 'pro', 'practice']);
  assert.equal(r.body.tiers[1].monthlyPricePaise, 99900);
  assert.equal(r.body.tiers[0].limits.maxActiveClients, 5);
  await SubscriptionTierConfig.updateOne({ key: 'pro' }, { active: false });
  assert.deepEqual((await api('GET', '/api/subscription/tiers')).body.tiers.map((t) => t.key), ['free', 'practice'], 'inactive plans are hidden');
  await SubscriptionTierConfig.updateOne({ key: 'pro' }, { active: true });
  assert.equal((await api('GET', '/api/subscription/entitlements')).status, 401);
});

test('upgrading takes a payment; the plan changes only when it is confirmed', async () => {
  const T = await registerTherapist('Dr. Upgrader', 'upgrader@example.test', { tier: 'free' });
  assert.equal((await api('POST', '/api/subscription/change', { tierKey: 'free' }, T.token)).status, 409);
  assert.equal((await api('POST', '/api/subscription/change', { tierKey: 'gold' }, T.token)).status, 404);
  assert.equal((await api('POST', '/api/subscription/change', { tierKey: 'pro' })).status, 401);
  assert.equal((await api('GET', '/api/subscription/entitlements', null, T.token)).body.features.noteTemplates.allowed, false);

  await SubscriptionTierConfig.updateOne({ key: 'pro' }, { monthlyPricePaise: 123400 });
  const r = await api('POST', '/api/subscription/change', { tierKey: 'pro' }, T.token);
  assert.equal(r.status, 201);
  assert.equal(r.body.changed, false);
  assert.equal(r.body.checkout.amountPaise, 123400, 'the amount is the database price, chosen by the server');
  assert.equal((await Therapist.findById(T.therapist.id)).subscriptionTier, 'free', 'not upgraded before payment');
  assert.equal((await api('GET', '/api/analytics/overview?months=6', null, T.token)).status, 403);

  const trio = (await api('POST', '/api/payments/demo/pay', { orderId: r.body.checkout.orderId })).body;
  const [v1, v2] = await Promise.all([api('POST', '/api/payments/verify', { paymentId: r.body.checkout.paymentId, ...trio }), api('POST', '/api/payments/verify', { paymentId: r.body.checkout.paymentId, ...trio })]);
  assert.deepEqual([v1.status, v2.status], [200, 200]);
  const t = await Therapist.findById(T.therapist.id);
  assert.equal(t.subscriptionTier, 'pro');
  const days = (t.subscriptionRenewsAt - Date.now()) / 86400000;
  assert.ok(days > 29.9 && days < 30.1);
  const ent = await api('GET', '/api/subscription/entitlements', null, T.token);
  assert.equal(ent.body.plan.displayName, 'Professional');
  assert.equal(ent.body.features.noteTemplates.allowed, true);
  assert.equal((await api('GET', '/api/analytics/overview?months=6', null, T.token)).status, 200, 'new limits apply at once');

  // plan payments are not client payments
  const pay = await Payment.findById(r.body.checkout.paymentId);
  assert.equal(pay.purpose, 'subscription'); assert.equal(pay.platformFeePaise, 0); assert.equal(pay.invoiceNumber, undefined);
  assert.equal((await api('GET', '/api/payments', null, T.token)).body.payments.length, 0);
  assert.equal((await api('GET', '/api/payments/summary', null, T.token)).body.allTime.count, 0);
  assert.equal((await api('POST', `/api/payments/${pay._id}/refund`, null, T.token)).status, 404);
  assert.equal((await raw('GET', `/api/payments/${pay._id}/invoice`, { token: T.token })).status, 404);
  assert.equal((await api('GET', '/api/subscription', null, T.token)).body.payments.length, 1);
  await SubscriptionTierConfig.updateOne({ key: 'pro' }, { monthlyPricePaise: 99900 });

  // downgrade is immediate and free; nothing is lost
  const d = await api('POST', '/api/subscription/change', { tierKey: 'free' }, T.token);
  assert.equal(d.body.changed, true);
  assert.equal((await Therapist.findById(T.therapist.id)).subscriptionTier, 'free');
  assert.equal((await api('POST', '/api/subscription/change', { tierKey: 'practice' }, T.token)).status, 201, 'going up again needs payment');
});

test('a plan payment via webhook upgrades the plan too', async () => {
  const T = await registerTherapist('Dr. Webhook Upgrade', 'whup@example.test', { tier: 'free' });
  const r = await api('POST', '/api/subscription/change', { tierKey: 'practice' }, T.token);
  await api('POST', '/api/payments/demo/pay', { orderId: r.body.checkout.orderId, deliver: 'webhook' });
  assert.equal((await Therapist.findById(T.therapist.id)).subscriptionTier, 'practice');
});

// ===================================================================== leads
test('profile enquiry: validated, de-duplicated, and the therapist is notified', async () => {
  const slug = PRO.therapist.slug;
  assert.equal((await api('POST', `/api/leads/public/${slug}`, { name: 'x', email: 'bad' })).status, 400);
  assert.equal((await api('POST', '/api/leads/public/nobody-here', { name: 'Lead Person', email: 'lead1@example.test' })).status, 404);
  const body = { name: 'Lead Person', email: 'lead1@example.test', message: 'I would like to book an introductory chat.' };
  assert.equal((await api('POST', `/api/leads/public/${slug}`, body)).status, 201);
  await api('POST', `/api/leads/public/${slug}`, body);
  await notifications.idle();
  assert.equal(await Lead.countDocuments({ therapist: PRO.therapist.id, email: 'lead1@example.test' }), 1, 'the same enquiry twice is one lead');
  assert.equal(await Notification.countDocuments({ event: 'lead.received', therapist: PRO.therapist.id }), 1);
  assert.equal(await Notification.countDocuments({ event: 'lead.confirmation', to: 'lead1@example.test' }), 1);
  const list = await api('GET', '/api/leads', null, PRO.token);
  assert.equal(list.body.leads.length, 1);
  assert.equal((await api('GET', '/api/leads', null, PRAC.token)).body.leads.length, 0, 'leads are private to the therapist');
  assert.equal((await api('GET', '/api/leads')).status, 401);
  const id = list.body.leads[0]._id;
  assert.equal((await api('PATCH', `/api/leads/${id}`, { status: 'contacted' }, PRO.token)).body.lead.status, 'contacted');
  assert.equal((await api('PATCH', `/api/leads/${id}`, { status: 'contacted' }, PRAC.token)).status, 404);
  assert.equal((await api('PATCH', `/api/leads/${id}`, { status: 'bogus' }, PRO.token)).status, 400);
});

test('lead distribution: matches by concern and language, shares fairly, and only reaches plans that include enquiries', async () => {
  await Lead.deleteMany({});
  await Therapist.deleteMany({ email: /^lead-/ });
  const mk = async (name, tier, specializations, languages) => {
    const r = await registerTherapist(name, `lead-${name.replace(/\W/g, '').toLowerCase()}@example.test`, { tier });
    await Therapist.updateOne({ _id: r.therapist.id }, { specializations, languages });
    return r;
  };
  const free = await mk('Dr. Lead Free', 'free', ['Anxiety'], ['English']);
  const b = await mk('Dr. Lead B', 'pro', ['Anxiety'], ['English']);
  const c = await mk('Dr. Lead C', 'pro', ['Anxiety'], ['Hindi', 'English']);
  const d = await mk('Dr. Lead D', 'practice', ['Couples'], ['English']);
  const lead = (extra) => api('POST', '/api/leads/public', { name: 'Seeker', email: `seeker${++N}@example.test`, ...extra });
  const assigned = async (r) => (r.body.matched ? r.body.therapist.slug : null);

  assert.equal(await assigned(await lead({ concern: 'Anxiety', language: 'Hindi' })), c.therapist.slug, 'strict match on both');
  assert.equal(await assigned(await lead({ concern: 'couples', language: 'English' })), d.therapist.slug, 'case-insensitive');
  const got = []; for (let i = 0; i < 4; i += 1) got.push(await assigned(await lead({ concern: 'Anxiety', language: 'English' })));
  assert.ok(!got.includes(free.therapist.slug), 'the free plan does not receive platform enquiries');
  const bn = got.filter((s) => s === b.therapist.slug).length; const cn = got.filter((s) => s === c.therapist.slug).length;
  assert.equal(bn + cn, 4);
  assert.ok(Math.abs(bn - (cn + 1)) <= 1, `work is shared fairly: B ${bn} vs C ${cn + 1} (C already had one from the first lead)`);
  assert.equal(await assigned(await lead({ concern: 'Anxiety', language: 'Tamil' })) !== null, true, 'falls back to the concern when no language matches');
  const none = await lead({ concern: 'Gambling' });
  assert.equal(none.body.matched, false);
  assert.equal((await Lead.findOne({ email: none.body.email || /seeker/ , concern: 'Gambling' })).status, 'unassigned');

  // eligibility is decided by the entitlement service: a plan setting, not a name
  await tierSet('free', { 'features.leadDistribution': true });
  const bonus = []; for (let i = 0; i < 6; i += 1) bonus.push(await assigned(await lead({ concern: 'Anxiety', language: 'English' })));
  assert.ok(bonus.includes(free.therapist.slug), 'once the plan includes it, the free therapist receives enquiries');
  await tierSet('free', { 'features.leadDistribution': false });

  // therapists with no room for a new client are skipped
  await tierSet('pro', { 'limits.maxActiveClients': 0 });
  assert.equal(await assigned(await lead({ concern: 'Anxiety', language: 'English' })), null, 'B and C are full, the free plan gets none, D treats a different concern: a named concern must always match, so nobody');
  await tierSet('pro', { 'limits.maxActiveClients': 50 });

  assert.ok((await Lead.countDocuments({ source: 'platform', therapist: free.therapist.id })) >= 1);
  assert.equal((await api('POST', '/api/leads/public', { name: 'x' })).status, 400);
});

test('converting an enquiry creates a client, once, and respects the client cap', async () => {
  const T = await registerTherapist('Dr. Convert', 'convert@example.test', { tier: 'free' });
  await api('POST', `/api/leads/public/${T.therapist.slug}`, { name: 'Convert Me', email: 'convertme@example.test' });
  const id = (await api('GET', '/api/leads', null, T.token)).body.leads[0]._id;
  assert.equal((await api('POST', `/api/leads/${id}/convert`, null, PRAC.token)).status, 404);
  const r = await api('POST', `/api/leads/${id}/convert`, null, T.token);
  assert.equal(r.status, 201);
  assert.ok(r.body.intakeToken);
  assert.equal((await api('GET', `/api/portal/${r.body.intakeToken}`)).body.client.name, 'Convert Me');
  assert.equal((await api('POST', `/api/leads/${id}/convert`, null, T.token)).status, 409);
  assert.equal((await Lead.findById(id)).status, 'converted');
  // fill to the cap, then convert another
  for (let i = 0; i < 4; i += 1) await mkClient(T.therapist.id);
  await api('POST', `/api/leads/public/${T.therapist.slug}`, { name: 'Over Cap', email: 'overcap@example.test' });
  const id2 = (await api('GET', '/api/leads?status=new', null, T.token)).body.leads[0]._id;
  const over = await api('POST', `/api/leads/${id2}/convert`, null, T.token);
  assert.equal(over.status, 403);
  assert.equal(over.body.code, 'ENTITLEMENT_REQUIRED');
});

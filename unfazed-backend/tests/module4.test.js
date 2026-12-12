const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { start, stop, api, raw, registerTherapist, istDate, allDays } = require('./helpers');
const Payment = require('../src/models/Payment');
const Session = require('../src/models/Session');
const Client = require('../src/models/Client');
const ClientPackage = require('../src/models/ClientPackage');
const SubscriptionTierConfig = require('../src/models/SubscriptionTierConfig');
const { getGateway, RazorpayDriver, hmac } = require('../src/services/paymentGateway');
const { expireHolds } = require('../src/services/paymentService');
const { _sent } = require('../src/services/notificationService');

let P; let Q; let svc; let slug;
let n = 0; let day = 2;
const nextDay = () => { day += 1; return day; };
const startOf = (d, hhmmUtc = '04:30') => new Date(`${istDate(d)}T${hhmmUtc}:00Z`).toISOString(); // 10:00 IST by default
const person = () => { n += 1; return { name: `Pay Client ${n}`, email: `payclient${n}@example.test`, timezone: 'Asia/Kolkata' }; };
const book = (startAt, body = {}) => api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt, client: person(), ...body });
const demoPay = (orderId, extra = {}) => api('POST', '/api/payments/demo/pay', { orderId, ...extra });
const verify = (paymentId, trio) => api('POST', '/api/payments/verify', { paymentId, ...trio });
const events = (name, filter = () => true) => _sent.filter((e) => e.event === name && filter(e.data));

/** Books a paid session and completes the payment through the browser-callback path. */
async function bookAndPay(d = nextDay(), body = {}) {
  const b = await book(startOf(d), body);
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const trio = (await demoPay(b.body.payment.checkout.orderId)).body;
  const v = await verify(b.body.payment.paymentId, trio);
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return { b, v, trio };
}

function signedWebhook(event, entity, eventId = `evt_${crypto.randomBytes(5).toString('hex')}`) {
  const body = JSON.stringify({ event, payload: { payment: { entity } } });
  return { body, headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': getGateway().signWebhook(Buffer.from(body)), 'x-razorpay-event-id': eventId } };
}
const sendWebhook = (w) => raw('POST', '/api/payments/webhook', { body: w.body, headers: w.headers });

before(async () => {
  await start();
  // A test-only plan: 5% platform fee, no client cap. (Real plans are covered by the Module 7 tests.)
  await SubscriptionTierConfig.create({ key: 'fee5', displayName: 'Test 5%', monthlyPricePaise: 0, platformFeeBps: 500, sortOrder: 99, limits: { maxActiveClients: null, analyticsHistoryMonths: 24 }, features: { noteTemplates: true, advancedAnalytics: true, leadDistribution: true } });
  P = await registerTherapist('Dr. Pay One', 'pay1@example.test', { tier: 'fee5' });
  Q = await registerTherapist('Dr. Pay Two', 'pay2@example.test');
  slug = P.therapist.slug;
  const r = await api('PUT', '/api/therapists/me', { services: [{ name: 'Therapy', durationMinutes: 60, pricePaise: 100000 }] }, P.token);
  svc = r.body.therapist.services[0].id;
  await api('PUT', '/api/scheduling/availability', { weeklyTemplate: allDays(), minNoticeHours: 0, bufferMinutes: 0 }, P.token);
});
after(stop);

test('gateway config is public and never exposes secrets', async () => {
  const r = await api('GET', '/api/payments/config');
  assert.equal(r.body.mode, 'demo');
  assert.equal(r.body.enabled, true);
  assert.ok(!/secret/i.test(JSON.stringify(r.body)));
});

test('billing settings are validated', async () => {
  assert.equal((await api('PUT', '/api/payments/settings', { gstin: 'NOT-A-GSTIN' }, P.token)).status, 400);
  assert.equal((await api('PUT', '/api/payments/settings', { advanceBps: 20000 }, P.token)).status, 400);
  assert.equal((await api('PUT', '/api/payments/settings', { gstRateBps: 5000 }, P.token)).status, 400);
  assert.equal((await api('PUT', '/api/payments/settings', { advanceBps: 5000 })).status, 401);
  const ok = await api('PUT', '/api/payments/settings', { legalName: 'Pay One Counselling', gstin: '29ABCDE1234F1Z5', address: '1 Test Road, Bengaluru', gstRateBps: 1800, advanceBps: 10000 }, P.token);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.billing.gstin, '29ABCDE1234F1Z5');
});

test('paid booking holds the slot as pending_payment; the server decides the amount', async () => {
  const d = nextDay();
  const startAt = startOf(d);
  const r = await book(startAt, { amount: 1, amountPaise: 1, price: 1 }); // client-sent amounts must be ignored
  assert.equal(r.status, 201);
  assert.equal(r.body.session.status, 'pending_payment');
  assert.equal(r.body.payment.required, true);
  assert.equal(r.body.payment.amountPaise, 100000);
  assert.equal(r.body.payment.checkout.amountPaise, 100000);
  assert.ok(r.body.session.holdExpiresAt);
  assert.ok(!JSON.stringify(r.body).includes('receiptTokenHash'));
  const p = await Payment.findById(r.body.payment.paymentId);
  assert.equal(p.status, 'created');
  assert.equal(p.platformFeeBps, 500);
  assert.equal(p.platformFeePaise, 5000);
  assert.equal(p.netAmountPaise, 95000);
  assert.equal(p.gateway, 'demo');
  // slot is held for everyone else
  assert.equal((await book(startAt)).status, 409);
  const slots = (await api('GET', `/api/scheduling/public/${slug}/slots?serviceId=${svc}&from=${istDate(d)}&to=${istDate(d)}`)).body.slots;
  assert.ok(!slots.some((s) => s.startAt === startAt));
  // therapist sees it as awaiting payment, and it is not counted as a real session
  const mine = await api('GET', '/api/scheduling/sessions?status=pending_payment', null, P.token);
  assert.ok(mine.body.sessions.some((s) => s.id === r.body.session.id && s.paymentStatus === 'pending'));
  const clients = await api('GET', '/api/clients', null, P.token);
  const holder = await Client.findById(p.client);
  assert.equal(clients.body.clients.find((c) => c.email === holder.email).sessionCount, 0, 'unpaid holds are not counted as sessions');
});

test('forged or mismatched verification is rejected and nothing is marked paid', async () => {
  const b = await book(startOf(nextDay()));
  const pid = b.body.payment.paymentId; const orderId = b.body.payment.checkout.orderId;
  assert.equal((await verify(pid, { razorpay_order_id: orderId, razorpay_payment_id: 'pay_forged_12345', razorpay_signature: 'f'.repeat(64) })).status, 400);
  const real = (await demoPay(orderId)).body;
  assert.equal((await verify(pid, { ...real, razorpay_payment_id: 'pay_other_99999' })).status, 400, 'signature is bound to the payment id');
  assert.equal((await verify(pid, { ...real, razorpay_order_id: 'order_demo_other' })).status, 404);
  assert.equal((await Payment.findById(pid)).status, 'created');
  const inv = await raw('GET', `/api/payments/public/${pid}/invoice?rt=${b.body.payment.receiptToken}`);
  assert.equal(inv.status, 409, 'no invoice before payment');
});

test('successful payment confirms the session, numbers the invoice, fires events once', async () => {
  const { b, v } = await bookAndPay();
  assert.equal(v.body.payment.status, 'paid');
  assert.match(v.body.payment.invoiceNumber || 'INV-pending', /^INV-\d{4}-\d{4}$|INV-pending/);
  const p = await Payment.findById(b.body.payment.paymentId);
  assert.equal(p.status, 'paid');
  assert.match(p.invoiceNumber, /^INV-\d{4}-\d{4}$/);
  assert.ok(p.gatewayTransactionId.startsWith('pay_demo_'));
  assert.equal((await Session.findById(b.body.session.id)).status, 'confirmed');
  assert.equal((await Session.findById(b.body.session.id)).paymentStatus, 'paid');
  assert.equal((await Session.findById(b.body.session.id)).holdExpiresAt, undefined);
  assert.equal(events('booking.confirmed', (d) => d.sessionId === b.body.session.id).length, 1);
  assert.equal(events('payment.captured', (d) => d.paymentId === String(p._id)).length, 1);

  // verifying again changes nothing
  const trio = (await demoPay(b.body.payment.checkout.orderId)).body; // a different payment id for the same order must not create a second payment
  const again = await verify(b.body.payment.paymentId, trio);
  assert.equal(again.status, 200);
  assert.equal((await Payment.findById(p._id)).gatewayTransactionId, p.gatewayTransactionId);
  assert.equal((await Payment.findById(p._id)).invoiceNumber, p.invoiceNumber);
  assert.equal(events('booking.confirmed', (d) => d.sessionId === b.body.session.id).length, 1);
});

test('browser callback and webhook racing each other: processed exactly once', async () => {
  const b = await book(startOf(nextDay()));
  const pid = b.body.payment.paymentId; const orderId = b.body.payment.checkout.orderId;
  const payId = getGateway().newPaymentId();
  const trio = { razorpay_order_id: orderId, razorpay_payment_id: payId, razorpay_signature: getGateway().signPayment(orderId, payId) };
  const hook = () => sendWebhook(signedWebhook('payment.captured', { id: payId, order_id: orderId, amount: 100000 }));
  const results = await Promise.all([verify(pid, trio), hook(), verify(pid, trio), hook(), verify(pid, trio)]);
  results.forEach((r) => assert.ok([200].includes(r.status), `status ${r.status}`));
  const paid = await Payment.find({ gatewayOrderId: orderId });
  assert.equal(paid.length, 1);
  assert.equal(paid[0].status, 'paid');
  assert.equal(events('booking.confirmed', (d) => d.sessionId === b.body.session.id).length, 1);
  assert.equal(events('payment.captured', (d) => d.paymentId === pid).length, 1);
  const numbers = (await Payment.find({ therapist: P.therapist.id, invoiceNumber: { $exists: true } })).map((x) => x.invoiceNumber);
  assert.equal(new Set(numbers).size, numbers.length, 'invoice numbers are unique');
});

test('webhook: signature required; payment confirmed even if the browser never calls back', async () => {
  const b = await book(startOf(nextDay()));
  const orderId = b.body.payment.checkout.orderId; const pid = b.body.payment.paymentId;
  const w = signedWebhook('payment.captured', { id: 'pay_demo_webhookonly1', order_id: orderId, amount: 100000 });
  assert.equal((await raw('POST', '/api/payments/webhook', { body: w.body, headers: { 'Content-Type': 'application/json' } })).status, 400, 'missing signature');
  assert.equal((await raw('POST', '/api/payments/webhook', { body: w.body, headers: { ...w.headers, 'x-razorpay-signature': 'a'.repeat(64) } })).status, 400, 'wrong signature');
  assert.equal((await raw('POST', '/api/payments/webhook', { body: w.body + ' ', headers: w.headers })).status, 400, 'tampered body');
  assert.equal((await Payment.findById(pid)).status, 'created');

  assert.equal((await sendWebhook(w)).status, 200);
  assert.equal((await Payment.findById(pid)).status, 'paid');
  assert.equal((await Session.findById(b.body.session.id)).status, 'confirmed');

  const dup = JSON.parse((await sendWebhook(w)).buffer.toString());
  assert.equal(dup.reason, 'duplicate');
  assert.equal(events('payment.captured', (d) => d.paymentId === pid).length, 1);
});

test('webhook with the wrong amount is not accepted; failures are recorded', async () => {
  const b = await book(startOf(nextDay()));
  const orderId = b.body.payment.checkout.orderId; const pid = b.body.payment.paymentId;
  const bad = await sendWebhook(signedWebhook('payment.captured', { id: 'pay_demo_cheap_0001', order_id: orderId, amount: 100 }));
  assert.equal(JSON.parse(bad.buffer.toString()).reason, 'amount mismatch');
  const p = await Payment.findById(pid);
  assert.equal(p.status, 'created');
  assert.equal(p.requiresAttention, true);
  await sendWebhook(signedWebhook('payment.failed', { id: 'pay_demo_fail_0001', order_id: orderId, amount: 100000, error_description: 'Card declined' }));
  const after = await Payment.findById(pid);
  assert.equal(after.attempts, 1);
  assert.equal(after.lastError, 'Card declined');
  assert.equal(after.status, 'created', 'a failed attempt can be retried on the same order');
  const unknown = await sendWebhook(signedWebhook('payment.captured', { id: 'pay_x', order_id: 'order_nonexistent', amount: 5 }));
  assert.equal(unknown.status, 200, 'unknown orders are acknowledged so the gateway stops retrying');
});

const pdfText = (buf) => {
  const f = path.join(os.tmpdir(), `inv-${Date.now()}-${Math.random()}.pdf`);
  fs.writeFileSync(f, buf);
  try { return execFileSync('pdftotext', ['-layout', f, '-']).toString(); } catch (e) { return null; } finally { fs.unlinkSync(f); }
};

test('GST-style invoice PDF: correct figures; only the right people can download it', async () => {
  const { b } = await bookAndPay();
  const pid = b.body.payment.paymentId; const rt = b.body.payment.receiptToken;
  const p = await Payment.findById(pid);

  const mine = await raw('GET', `/api/payments/${pid}/invoice`, { token: P.token });
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get('content-type'), 'application/pdf');
  assert.equal(mine.buffer.subarray(0, 5).toString(), '%PDF-');
  const text = pdfText(mine.buffer);
  if (text) {
    assert.ok(text.includes('TAX INVOICE'));
    assert.ok(text.includes(p.invoiceNumber));
    assert.ok(text.includes('Pay One Counselling') && text.includes('29ABCDE1234F1Z5'));
    assert.ok(text.includes('INR 847.46'), 'taxable value = 1000 / 1.18');
    assert.ok(text.includes('CGST @ 9%') && text.includes('SGST @ 9%') && text.includes('INR 76.27'));
    assert.ok(text.includes('INR 1,000.00'));
    assert.ok(!text.includes('platform') && !text.includes('950'), 'client invoice must not show the platform fee or net amount');
  }
  assert.equal((await raw('GET', `/api/payments/${pid}/invoice`, { token: Q.token })).status, 404, 'other therapist');
  assert.equal((await raw('GET', `/api/payments/${pid}/invoice`)).status, 401);
  assert.equal((await raw('GET', `/api/payments/public/${pid}/invoice?rt=wrongwrongwrong`)).status, 404);
  assert.equal((await raw('GET', `/api/payments/public/${pid}/invoice`)).status, 400);
  assert.equal((await raw('GET', `/api/payments/public/${pid}/invoice?rt=${rt}`)).status, 200);

  // a therapist without a GSTIN issues a bill of supply with no tax lines
  await api('PUT', '/api/payments/settings', { gstin: '' }, P.token);
  const { b: b2 } = await bookAndPay();
  const plain = pdfText((await raw('GET', `/api/payments/${b2.body.payment.paymentId}/invoice`, { token: P.token })).buffer);
  if (plain) { assert.ok(plain.includes('BILL OF SUPPLY')); assert.ok(!plain.includes('CGST')); }
  await api('PUT', '/api/payments/settings', { gstin: '29ABCDE1234F1Z5' }, P.token);
});

test('unpaid holds expire and free the slot; late payments are handled safely', async () => {
  // case 1: hold expires, nobody else books, payment arrives late -> booking is restored
  const d1 = nextDay();
  const b1 = await book(startOf(d1));
  await Session.updateOne({ _id: b1.body.session.id }, { holdExpiresAt: new Date(Date.now() - 1000) });
  const slots = (await api('GET', `/api/scheduling/public/${slug}/slots?serviceId=${svc}&from=${istDate(d1)}&to=${istDate(d1)}`)).body.slots;
  assert.ok(slots.some((s) => s.startAt === startOf(d1)), 'slot is released after the hold expires');
  assert.equal((await Session.findById(b1.body.session.id)).paymentStatus, 'expired');
  assert.equal((await Payment.findById(b1.body.payment.paymentId)).status, 'expired');
  await sendWebhook(signedWebhook('payment.captured', { id: 'pay_demo_late_0001', order_id: b1.body.payment.checkout.orderId, amount: 100000 }));
  assert.equal((await Session.findById(b1.body.session.id)).status, 'confirmed', 'late payment restores the free slot');
  assert.equal((await Payment.findById(b1.body.payment.paymentId)).requiresAttention, false);

  // case 2: hold expires, someone else takes the slot, payment arrives late -> flagged for refund
  const d2 = nextDay();
  const b2 = await book(startOf(d2));
  await Session.updateOne({ _id: b2.body.session.id }, { holdExpiresAt: new Date(Date.now() - 1000) });
  assert.equal(await expireHolds(), 1);
  const taker = await book(startOf(d2));
  assert.equal(taker.status, 201);
  await sendWebhook(signedWebhook('payment.captured', { id: 'pay_demo_late_0002', order_id: b2.body.payment.checkout.orderId, amount: 100000 }));
  const flagged = await Payment.findById(b2.body.payment.paymentId);
  assert.equal(flagged.status, 'paid');
  assert.equal(flagged.requiresAttention, true);
  assert.match(flagged.attentionReason, /refund/i);
  assert.equal((await Session.findById(b2.body.session.id)).status, 'cancelled', 'the other person keeps the slot');
  assert.equal(await Session.countDocuments({ therapist: P.therapist.id, startAt: new Date(startOf(d2)), isActive: true }), 1);
  const attention = await api('GET', '/api/payments?attention=true', null, P.token);
  assert.ok(attention.body.payments.some((x) => x.id === String(flagged._id)));
});

test('refunds: only paid payments, only by the owning therapist', async () => {
  const { b } = await bookAndPay();
  const pid = b.body.payment.paymentId;
  assert.equal((await api('POST', `/api/payments/${pid}/refund`, null, Q.token)).status, 404);
  const r = await api('POST', `/api/payments/${pid}/refund`, null, P.token);
  assert.equal(r.status, 200);
  assert.equal(r.body.payment.status, 'refunded');
  assert.ok(r.body.payment.refundId.startsWith('rfnd_demo_'));
  assert.equal((await Session.findById(b.body.session.id)).paymentStatus, 'refunded');
  assert.equal((await api('POST', `/api/payments/${pid}/refund`, null, P.token)).status, 409);
  const unpaid = await book(startOf(nextDay()));
  assert.equal((await api('POST', `/api/payments/${unpaid.body.payment.paymentId}/refund`, null, P.token)).status, 409);
});

test('cancelling a paid session suggests a refund', async () => {
  const { b } = await bookAndPay();
  const r = await api('PATCH', `/api/scheduling/sessions/${b.body.session.id}`, { status: 'cancelled' }, P.token);
  assert.equal(r.body.refundSuggested, true);
});

test('fees come from the tier configuration in the database, frozen per payment', async () => {
  const before = await book(startOf(nextDay()));
  await SubscriptionTierConfig.updateOne({ key: 'fee5' }, { platformFeeBps: 1000 });
  const after = await book(startOf(nextDay()));
  const [pa, pb] = await Promise.all([Payment.findById(before.body.payment.paymentId), Payment.findById(after.body.payment.paymentId)]);
  assert.equal(pa.platformFeePaise, 5000);
  assert.equal(pb.platformFeePaise, 10000);
  assert.equal(pb.netAmountPaise, 90000);
  await SubscriptionTierConfig.updateOne({ key: 'fee5' }, { platformFeeBps: 500 });
});

test('advance percentage: partial advance, and zero means book now / pay later', async () => {
  await api('PUT', '/api/payments/settings', { advanceBps: 3000 }, P.token);
  const partial = await book(startOf(nextDay()));
  assert.equal(partial.body.payment.amountPaise, 30000);
  await api('PUT', '/api/payments/settings', { advanceBps: 0 }, P.token);
  const free = await book(startOf(nextDay()));
  assert.equal(free.body.session.status, 'confirmed');
  assert.equal(free.body.payment.required, false);
  await api('PUT', '/api/payments/settings', { advanceBps: 10000 }, P.token);
});

test('dashboard summary and payment list are scoped and add up', async () => {
  const list = await api('GET', '/api/payments?status=paid', null, P.token);
  const gross = list.body.payments.reduce((t, p) => t + p.amountPaise, 0);
  const net = list.body.payments.reduce((t, p) => t + p.netAmountPaise, 0);
  const sum = await api('GET', '/api/payments/summary', null, P.token);
  assert.equal(sum.body.allTime.grossPaise, gross);
  assert.equal(sum.body.allTime.netPaise, net);
  assert.equal(sum.body.allTime.grossPaise - sum.body.allTime.netPaise, sum.body.allTime.feesPaise);
  assert.ok(sum.body.thisMonth.count >= 1);
  assert.equal((await api('GET', '/api/payments', null, Q.token)).body.payments.length, 0);
  assert.equal((await api('GET', '/api/payments/summary', null, Q.token)).body.allTime.count, 0);
  assert.equal((await api('GET', '/api/payments')).status, 401);
});

test('packages: sizes limited to 3/6/12; purchase, payment, expiry, credits', async () => {
  const bad = await api('POST', '/api/payments/packages', { name: 'Odd', sessionCount: 4, perSessionPricePaise: 80000, validityDays: 30 }, P.token);
  assert.equal(bad.status, 400);
  assert.equal((await api('POST', '/api/payments/packages', { name: 'x', sessionCount: 3, perSessionPricePaise: 80000, validityDays: 30 }, P.token)).status, 400);
  const created = await api('POST', '/api/payments/packages', { name: 'Starter 3', sessionCount: 3, perSessionPricePaise: 80000, validityDays: 30 }, P.token);
  assert.equal(created.status, 201);
  assert.equal(created.body.package.totalPricePaise, 240000);
  assert.equal((await api('POST', '/api/payments/packages', { name: 'Starter 3', sessionCount: 3, perSessionPricePaise: 80000, validityDays: 30 })).status, 401);
  const pkgId = created.body.package._id;

  const pub = await api('GET', `/api/payments/public/${slug}/packages`);
  assert.equal(pub.body.packages.length, 1);
  assert.equal(pub.body.packages[0].totalPricePaise, 240000);

  const buyer = person();
  const buy = await api('POST', `/api/payments/public/${slug}/packages/${pkgId}/purchase`, { client: buyer });
  assert.equal(buy.status, 201);
  assert.equal(buy.body.payment.checkout.amountPaise, 240000);
  const portalToken = buy.body.portalToken;
  assert.ok(portalToken);
  assert.equal((await api('GET', `/api/portal/${portalToken}`)).body.packages.length, 0, 'not active until paid');
  assert.equal((await book(startOf(nextDay()), { portalToken, usePackage: true })).status, 409, 'cannot use an unpaid package');

  // pay via the webhook path this time
  await demoPay(buy.body.payment.checkout.orderId, { deliver: 'webhook' });
  const portal = await api('GET', `/api/portal/${portalToken}`);
  assert.equal(portal.body.packages.length, 1);
  assert.equal(portal.body.packages[0].sessionsRemaining, 3);
  const days = (new Date(portal.body.packages[0].expiresAt) - Date.now()) / 86400000;
  assert.ok(days > 29.9 && days < 30.1, `expiry ~30 days, got ${days}`);

  // book three sessions with credits: no payment needed
  const booked = [];
  for (let i = 0; i < 3; i += 1) {
    const r = await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: startOf(nextDay()), portalToken, usePackage: true });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.session.status, 'confirmed');
    assert.equal(r.body.payment.required, false);
    assert.equal(r.body.usedPackage.sessionsRemaining, 2 - i);
    booked.push(r.body.session.id);
  }
  // the fourth is refused, and does not leave a slot locked
  const d4 = nextDay();
  const fourth = await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: startOf(d4), portalToken, usePackage: true });
  assert.equal(fourth.status, 409);
  assert.equal(await Session.countDocuments({ therapist: P.therapist.id, startAt: new Date(startOf(d4)), isActive: true }), 0);

  // concurrent use of the last credits cannot overspend
  await api('PATCH', `/api/scheduling/sessions/${booked[0]}`, { status: 'cancelled' }, P.token);
  assert.equal((await api('GET', `/api/portal/${portalToken}`)).body.packages[0].sessionsRemaining, 1, 'cancelling returns the credit');
  const racers = await Promise.all([nextDay(), nextDay(), nextDay()].map((d) => api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: startOf(d), portalToken, usePackage: true })));
  assert.equal(racers.filter((r) => r.status === 201).length, 1, 'only one credit was left');
  assert.equal((await ClientPackage.findOne({ client: (await Client.findOne({ email: buyer.email }))._id })).sessionsUsed, 3);

  // expiry
  await ClientPackage.updateMany({ client: (await Client.findOne({ email: buyer.email }))._id }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await api('GET', `/api/portal/${portalToken}`)).body.packages.length, 0, 'expired packages are not offered');
  assert.equal((await api('POST', `/api/scheduling/public/${slug}/book`, { serviceId: svc, startAt: startOf(nextDay()), portalToken, usePackage: true })).status, 409);
  const sold = await api('GET', '/api/payments/packages/sold', null, P.token);
  assert.equal(sold.body.clientPackages[0].status, 'expired');
  assert.equal((await book(startOf(nextDay()), { usePackage: true })).status, 400, 'a package needs the private link');
});

test('portal: client sees only their own payments and invoices', async () => {
  const { b } = await bookAndPay(nextDay(), { client: person() });
  const token = b.body.intakeToken;
  const mine = await api('GET', `/api/portal/${token}/payments`);
  assert.equal(mine.body.payments.length, 1);
  assert.equal((await raw('GET', `/api/portal/${token}/payments/${mine.body.payments[0].id}/invoice`)).status, 200);
  const other = (await book(startOf(nextDay()))).body.intakeToken;
  assert.equal((await api('GET', `/api/portal/${other}/payments`)).body.payments.length, 0);
  assert.equal((await raw('GET', `/api/portal/${other}/payments/${mine.body.payments[0].id}/invoice`)).status, 404, "cannot read someone else's invoice");
  assert.ok(!JSON.stringify(mine.body).includes('platformFee'));
});

test('client profile shows payment history to the therapist', async () => {
  const c = await Client.findOne({ therapist: P.therapist.id });
  const r = await api('GET', `/api/clients/${c._id}`, null, P.token);
  assert.ok(Array.isArray(r.body.payments));
  assert.equal((await api('GET', `/api/clients/${c._id}`, null, Q.token)).status, 404);
});

test('Razorpay driver: signature rules match the documented algorithm; secrets stay server-side', async () => {
  const fakeClient = { orders: { create: async (o) => ({ id: 'order_test123', amount: o.amount, currency: o.currency }) }, payments: { refund: async () => ({ id: 'rfnd_test123' }) } };
  const d = new RazorpayDriver({ keyId: 'rzp_test_abc', keySecret: 'key_secret_value', webhookSecret: 'whsec_value', client: fakeClient });
  const sig = crypto.createHmac('sha256', 'key_secret_value').update('order_1|pay_1').digest('hex');
  assert.equal(d.verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_1', signature: sig }), true);
  assert.equal(d.verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_2', signature: sig }), false);
  assert.equal(d.verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_1', signature: '' }), false);
  const body = Buffer.from('{"event":"payment.captured"}');
  const wsig = crypto.createHmac('sha256', 'whsec_value').update(body).digest('hex');
  assert.equal(d.verifyWebhookSignature(body, wsig), true);
  assert.equal(d.verifyWebhookSignature(Buffer.from('{"event":"x"}'), wsig), false);
  assert.equal(new RazorpayDriver({ keyId: 'k', keySecret: 's', webhookSecret: '', client: fakeClient }).verifyWebhookSignature(body, wsig), false, 'no webhook secret configured: reject');
  assert.deepEqual(await d.createOrder({ amountPaise: 5000, receipt: 'r1', notes: {} }), { id: 'order_test123', amount: 5000, currency: 'INR' });
  assert.deepEqual(d.publicConfig(), { mode: 'razorpay', keyId: 'rzp_test_abc', currency: 'INR' });
  assert.ok(!JSON.stringify(d.publicConfig()).includes('key_secret_value'));
  assert.equal(hmac('a', 'b').length, 64);
});

test('env keys switch to the Razorpay driver; production without keys disables payments', async () => {
  const saved = { id: process.env.RAZORPAY_KEY_ID, secret: process.env.RAZORPAY_KEY_SECRET, env: process.env.NODE_ENV };
  process.env.RAZORPAY_KEY_ID = 'rzp_test_envkey'; process.env.RAZORPAY_KEY_SECRET = 'env_secret'; process.env.RAZORPAY_WEBHOOK_SECRET = 'env_webhook';
  assert.equal(getGateway().mode, 'razorpay');
  const cfg = await api('GET', '/api/payments/config');
  assert.equal(cfg.body.mode, 'razorpay'); assert.equal(cfg.body.keyId, 'rzp_test_envkey');
  assert.ok(!JSON.stringify(cfg.body).includes('env_secret') && !JSON.stringify(cfg.body).includes('env_webhook'));
  assert.equal((await api('POST', '/api/payments/demo/pay', { orderId: 'x' })).status, 404, 'demo endpoint is off when real keys exist');
  delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; delete process.env.RAZORPAY_WEBHOOK_SECRET;

  process.env.NODE_ENV = 'production';
  assert.equal(getGateway(), null);
  assert.equal((await api('GET', '/api/payments/config')).body.enabled, false);
  const d = nextDay();
  const r = await book(startOf(d));
  assert.equal(r.status, 503);
  assert.equal(await Session.countDocuments({ therapist: P.therapist.id, startAt: new Date(startOf(d)), isActive: true }), 0, 'no slot is held when payments are unavailable');
  process.env.NODE_ENV = saved.env;
  if (saved.id) process.env.RAZORPAY_KEY_ID = saved.id;
  if (saved.secret) process.env.RAZORPAY_KEY_SECRET = saved.secret;
});

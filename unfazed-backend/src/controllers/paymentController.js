const crypto = require('crypto');
const { fromZonedTime } = require('date-fns-tz');
const Payment = require('../models/Payment');
const Package = require('../models/Package');
const ClientPackage = require('../models/ClientPackage');
const Therapist = require('../models/Therapist');
const { ApiError } = require('../middleware/errorHandler');
const { getGateway } = require('../services/paymentGateway');
const paymentService = require('../services/paymentService');
const { generateInvoicePdf } = require('../services/invoiceService');
const { resolveClient } = require('../services/clientService');
const { hashToken } = require('../utils/tokens');
const { formatInTimeZone } = require('date-fns-tz');

const publicView = (p) => ({
  id: p._id, status: p.status, purpose: p.purpose, description: p.description, amountPaise: p.amountPaise,
  invoiceNumber: p.invoiceNumber || null, paidAt: p.paidAt || null,
});

async function sendInvoice(res, payment) {
  if (payment.status !== 'paid' && payment.status !== 'refunded') throw new ApiError(409, 'An invoice is available once the payment is complete');
  if (!payment.invoiceNumber) throw new ApiError(409, 'The invoice is still being prepared. Please try again in a moment');
  const therapist = await Therapist.findById(payment.therapist);
  const pdf = await generateInvoicePdf({ payment, therapist });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${payment.invoiceNumber}.pdf"`, 'Cache-Control': 'private, no-store' });
  res.send(pdf);
}

/** Loads a payment using the payer's receipt token (proof that they started this payment). */
async function paymentByReceipt(req) {
  const rt = String(req.query.rt || '');
  const payment = await Payment.findById(req.params.paymentId).select('+receiptTokenHash');
  if (!payment || !rt || payment.receiptTokenHash !== hashToken(rt)) throw new ApiError(404, 'Payment not found');
  return payment;
}

// ------------------------------------------------------------- PUBLIC

exports.getConfig = (req, res) => {
  const gateway = getGateway();
  res.json({ success: true, enabled: Boolean(gateway), ...(gateway ? gateway.publicConfig() : { mode: 'disabled' }) });
};

exports.getPublicPayment = async (req, res) => {
  const payment = await paymentByReceipt(req);
  const gateway = getGateway();
  const therapist = await Therapist.findById(payment.therapist).select('name slug');
  let session = null;
  if (payment.session) {
    const Session = require('../models/Session');
    const s = await Session.findById(payment.session);
    if (s) session = { startAt: s.startAt, endAt: s.endAt, status: s.status, holdExpiresAt: s.holdExpiresAt, clientTimezone: s.clientTimezone };
  }
  const payable = ['created', 'expired'].includes(payment.status) && gateway && gateway.mode === payment.gateway;
  res.json({
    success: true,
    payment: publicView(payment),
    therapist: { name: therapist.name, slug: therapist.slug },
    session,
    checkout: payable ? { orderId: payment.gatewayOrderId, paymentId: payment._id, ...gateway.publicConfig(), amountPaise: payment.amountPaise, currency: payment.currency, description: payment.description } : null,
  });
};

/** Browser callback after checkout. Safe: nothing is trusted until the signature checks out. */
exports.verifyPayment = async (req, res) => {
  const { paymentId, razorpay_order_id: orderId, razorpay_payment_id: gatewayPaymentId, razorpay_signature: signature } = req.body;
  const payment = await Payment.findById(paymentId);
  if (!payment || payment.gatewayOrderId !== orderId) throw new ApiError(404, 'Payment not found');

  const gateway = getGateway();
  if (!gateway || !gateway.verifyPaymentSignature({ orderId, paymentId: gatewayPaymentId, signature })) {
    throw new ApiError(400, 'We could not verify this payment. If money was deducted, it will be matched automatically within a few minutes');
  }
  const { payment: updated } = await paymentService.confirmPayment({ paymentId: payment._id, gatewayPaymentId });
  res.json({ success: true, payment: publicView(updated) });
};

exports.downloadPublicInvoice = async (req, res) => sendInvoice(res, await paymentByReceipt(req));

/** Razorpay calls this. Needs the RAW body to check the signature (see app.js). */
exports.webhook = async (req, res) => {
  const result = await paymentService.processWebhook({
    rawBody: req.rawBody || Buffer.from(''),
    signature: req.headers['x-razorpay-signature'],
    eventId: req.headers['x-razorpay-event-id'],
  });
  res.json({ success: true, ...result });
};

/** DEMO MODE ONLY: plays the role of Razorpay so the whole flow can be tried without keys. */
exports.demoPay = async (req, res) => {
  const gateway = getGateway();
  if (!gateway || gateway.mode !== 'demo') throw new ApiError(404, 'Route not found');
  const { orderId, outcome = 'success', deliver = 'callback' } = req.body;
  const payment = await Payment.findOne({ gatewayOrderId: orderId, gateway: 'demo' });
  if (!payment) throw new ApiError(404, 'Payment not found');

  if (outcome === 'failure') {
    const body = Buffer.from(JSON.stringify({ event: 'payment.failed', payload: { payment: { entity: { id: gateway.newPaymentId(), order_id: orderId, amount: payment.amountPaise, error_description: 'Demo: payment declined' } } } }));
    await paymentService.processWebhook({ rawBody: body, signature: gateway.signWebhook(body), eventId: `evt_demo_${crypto.randomBytes(6).toString('hex')}` });
    return res.json({ success: true, outcome: 'failure' });
  }

  const gatewayPaymentId = gateway.newPaymentId();
  if (deliver === 'webhook') {
    const body = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: gatewayPaymentId, order_id: orderId, amount: payment.amountPaise } } } }));
    await paymentService.processWebhook({ rawBody: body, signature: gateway.signWebhook(body), eventId: `evt_demo_${crypto.randomBytes(6).toString('hex')}` });
    return res.json({ success: true, outcome: 'success', deliver: 'webhook' });
  }
  res.json({ success: true, outcome: 'success', deliver: 'callback', razorpay_order_id: orderId, razorpay_payment_id: gatewayPaymentId, razorpay_signature: gateway.signPayment(orderId, gatewayPaymentId) });
};

exports.listPublicPackages = async (req, res) => {
  const therapist = await Therapist.findOne({ slug: String(req.params.slug).toLowerCase() });
  if (!therapist) throw new ApiError(404, 'This therapist page does not exist');
  const packages = await Package.find({ therapist: therapist._id, active: true }).sort({ sessionCount: 1 });
  res.json({ success: true, packages: packages.map((p) => ({ id: p._id, name: p.name, description: p.description, sessionCount: p.sessionCount, perSessionPricePaise: p.perSessionPricePaise, totalPricePaise: p.totalPricePaise, validityDays: p.validityDays })) });
};

exports.purchasePackage = async (req, res) => {
  const therapist = await Therapist.findOne({ slug: String(req.params.slug).toLowerCase() });
  if (!therapist) throw new ApiError(404, 'This therapist page does not exist');
  const pkg = await Package.findOne({ _id: req.params.packageId, therapist: therapist._id, active: true });
  if (!pkg) throw new ApiError(404, 'That package is not available');

  const { client, newPortalToken } = await resolveClient({ therapist, portalToken: req.body.portalToken, clientInput: req.body.client });
  const cp = await ClientPackage.create({
    therapist: therapist._id, client: client._id, package: pkg._id, name: pkg.name,
    sessionsTotal: pkg.sessionCount, perSessionPricePaise: pkg.perSessionPricePaise, totalPaise: pkg.totalPricePaise, validityDays: pkg.validityDays,
  });
  let order;
  try {
    order = await paymentService.createOrder({ therapist, client, purpose: 'package', amountPaise: pkg.totalPricePaise, description: `${pkg.name} (${pkg.sessionCount} sessions)`, clientPackage: cp });
  } catch (err) { await ClientPackage.deleteOne({ _id: cp._id }); throw err; }
  await ClientPackage.updateOne({ _id: cp._id }, { payment: order.payment._id });

  res.status(201).json({ success: true, payment: { paymentId: order.payment._id, receiptToken: order.receiptToken, checkout: order.checkout }, intakeToken: newPortalToken, portalToken: newPortalToken });
};

// ------------------------------------------------------------- THERAPIST

exports.listPayments = async (req, res) => {
  const filter = { therapist: req.therapist._id, purpose: { $ne: 'subscription' } };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.clientId) filter.client = req.query.clientId;
  if (req.query.attention === 'true') filter.requiresAttention = true;
  const payments = await Payment.find(filter).sort({ createdAt: -1 }).limit(300).populate('client', 'name email');
  res.json({
    success: true,
    payments: payments.map((p) => ({ ...p.toTherapistView(), client: p.client ? { id: p.client._id, name: p.client.name, email: p.client.email } : null })),
  });
};

exports.getSummary = async (req, res) => {
  const monthStart = fromZonedTime(`${formatInTimeZone(new Date(), 'Asia/Kolkata', 'yyyy-MM')}-01T00:00:00`, 'Asia/Kolkata');
  const sum = (match) => Payment.aggregate([
    { $match: { therapist: req.therapist._id, purpose: { $ne: 'subscription' }, ...match } },
    { $group: { _id: null, count: { $sum: 1 }, grossPaise: { $sum: '$amountPaise' }, feesPaise: { $sum: '$platformFeePaise' }, netPaise: { $sum: '$netAmountPaise' } } },
  ]).then((r) => r[0] || { count: 0, grossPaise: 0, feesPaise: 0, netPaise: 0 });

  const [allTime, thisMonth, refunded, pending, attention] = await Promise.all([
    sum({ status: 'paid' }),
    sum({ status: 'paid', paidAt: { $gte: monthStart } }),
    sum({ status: 'refunded' }),
    Payment.countDocuments({ therapist: req.therapist._id, purpose: { $ne: 'subscription' }, status: 'created' }),
    Payment.countDocuments({ therapist: req.therapist._id, requiresAttention: true, status: 'paid' }),
  ]);
  const strip = ({ _id, ...rest }) => rest;
  res.json({ success: true, allTime: strip(allTime), thisMonth: strip(thisMonth), refunded: strip(refunded), pendingCount: pending, needsAttentionCount: attention });
};

exports.therapistInvoice = async (req, res) => {
  const payment = await Payment.findOne({ _id: req.params.id, therapist: req.therapist._id, purpose: { $ne: 'subscription' } });
  if (!payment) throw new ApiError(404, 'Payment not found');
  await sendInvoice(res, payment);
};

exports.refund = async (req, res) => {
  const payment = await Payment.findOne({ _id: req.params.id, therapist: req.therapist._id, purpose: { $ne: 'subscription' } });
  if (!payment) throw new ApiError(404, 'Payment not found');
  const updated = await paymentService.refundPayment(payment);
  res.json({ success: true, payment: updated.toTherapistView() });
};

exports.getSettings = (req, res) => res.json({ success: true, billing: req.therapist.billing });

exports.updateSettings = async (req, res) => {
  const t = req.therapist;
  ['legalName', 'gstin', 'address', 'gstRateBps', 'advanceBps'].forEach((k) => { if (req.body[k] !== undefined) t.billing[k] = req.body[k]; });
  await t.save();
  res.json({ success: true, billing: t.billing });
};

exports.listPackages = async (req, res) => {
  const packages = await Package.find({ therapist: req.therapist._id }).sort({ sessionCount: 1, createdAt: -1 });
  res.json({ success: true, packages });
};

exports.createPackage = async (req, res) => {
  const pkg = await Package.create({ ...pick(req.body, ['name', 'description', 'sessionCount', 'perSessionPricePaise', 'validityDays']), therapist: req.therapist._id });
  res.status(201).json({ success: true, package: pkg });
};

exports.updatePackage = async (req, res) => {
  const pkg = await Package.findOne({ _id: req.params.id, therapist: req.therapist._id });
  if (!pkg) throw new ApiError(404, 'Package not found');
  // Terms of packages already sold are frozen on the ClientPackage, so edits only affect future sales.
  Object.assign(pkg, pick(req.body, ['name', 'description', 'perSessionPricePaise', 'validityDays', 'active']));
  await pkg.save();
  res.json({ success: true, package: pkg });
};

exports.listSoldPackages = async (req, res) => {
  const list = await ClientPackage.find({ therapist: req.therapist._id, status: { $ne: 'pending_payment' } }).sort({ createdAt: -1 }).limit(200).populate('client', 'name email');
  res.json({ success: true, clientPackages: list.map((cp) => ({ ...cp.toSafe(), client: cp.client ? { id: cp.client._id, name: cp.client.name } : null })) });
};

function pick(obj, keys) {
  return keys.reduce((o, k) => (obj[k] !== undefined ? { ...o, [k]: obj[k] } : o), {});
}

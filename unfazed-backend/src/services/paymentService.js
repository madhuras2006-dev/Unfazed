const crypto = require('crypto');
const Payment = require('../models/Payment');
const Session = require('../models/Session');
const ClientPackage = require('../models/ClientPackage');
const Client = require('../models/Client');
const Therapist = require('../models/Therapist');
const WebhookEvent = require('../models/WebhookEvent');
const Counter = require('../models/Counter');
const { getGateway } = require('./paymentGateway');
const { getTierConfig } = require('./tierConfigService');
const { notify } = require('./notificationService');
const { ApiError } = require('../middleware/errorHandler');
const { generateToken, hashToken } = require('../utils/tokens');
const { currency, subscriptionPeriodDays } = require('../config/platform');
const { issuePortalLink } = require('./clientService');

function requireGateway() {
  const gateway = getGateway();
  if (!gateway) throw new ApiError(503, 'Online payments are not available right now');
  return gateway;
}

/** Creates a gateway order plus our own Payment record. The amount is always decided here, on the server. */
async function createOrder({ therapist, client, purpose, amountPaise, description, session, clientPackage, tierKey }) {
  const gateway = requireGateway();
  const tier = await getTierConfig(therapist);
  // A plan payment goes entirely to the platform, so no per-session fee applies to it.
  const feeBps = purpose === 'subscription' ? 0 : tier.platformFeeBps;
  const platformFeePaise = Math.round((amountPaise * feeBps) / 10000);

  const order = await gateway.createOrder({
    amountPaise,
    receipt: `unf_${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`,
    notes: { purpose, therapistId: String(therapist._id) },
  });

  const receiptToken = generateToken();
  const payment = await Payment.create({
    therapist: therapist._id,
    client: client?._id,
    tierKey,
    purpose,
    session: session?._id,
    clientPackage: clientPackage?._id,
    description,
    amountPaise,
    platformFeeBps: feeBps,
    platformFeePaise,
    netAmountPaise: amountPaise - platformFeePaise,
    currency,
    gateway: gateway.mode,
    gatewayOrderId: order.id,
    receiptTokenHash: hashToken(receiptToken),
  });

  return {
    payment,
    receiptToken,
    checkout: { paymentId: payment._id, orderId: order.id, amountPaise, currency, description, ...gateway.publicConfig() },
  };
}

/**
 * Marks a payment as paid. SAFE TO CALL TWICE (or at the same instant from the browser callback and
 * the webhook): the database update only succeeds for the first caller, and only that caller runs
 * the side effects (invoice number, confirming the session, activating the package, notifications).
 */
async function confirmPayment({ paymentId, gatewayPaymentId }) {
  const won = await Payment.findOneAndUpdate(
    { _id: paymentId, status: { $in: ['created', 'expired'] } },
    { $set: { status: 'paid', paidAt: new Date(), gatewayTransactionId: gatewayPaymentId } },
    { returnDocument: 'after' }
  );
  if (!won) return { payment: await Payment.findById(paymentId), firstTime: false };

  const [therapist, client] = await Promise.all([Therapist.findById(won.therapist), won.client ? Client.findById(won.client) : null]);

  if (won.purpose === 'subscription') {
    await applySideEffects(won, null);
    notify('payment.captured', { paymentId: String(won._id), therapistId: String(won.therapist), amountPaise: won.amountPaise });
    return { payment: won, firstTime: true };
  }

  // Invoice number + frozen invoice facts.
  const year = new Date().getFullYear();
  const seq = await Counter.next(`invoice:${won.therapist}:${year}`);
  const b = therapist.billing || {};
  const gstRateBps = b.gstin ? b.gstRateBps || 0 : 0;
  const taxable = gstRateBps ? Math.round((won.amountPaise * 10000) / (10000 + gstRateBps)) : won.amountPaise;
  const payment = await Payment.findByIdAndUpdate(
    won._id,
    {
      $set: {
        invoiceNumber: `INV-${year}-${String(seq).padStart(4, '0')}`,
        invoice: {
          legalName: b.legalName || therapist.name, gstin: b.gstin || '', address: b.address || '', gstRateBps,
          taxableValuePaise: taxable, gstPaise: won.amountPaise - taxable, clientName: client.name, clientEmail: client.email,
        },
      },
    },
    { returnDocument: 'after' }
  );

  await applySideEffects(payment, client);
  notify('payment.captured', { paymentId: String(payment._id), therapistId: String(payment.therapist), amountPaise: payment.amountPaise });
  return { payment, firstTime: true };
}

async function flagAttention(paymentId, reason) {
  await Payment.updateOne({ _id: paymentId }, { $set: { requiresAttention: true, attentionReason: reason } });
}

/** Sends the booking confirmation (and schedules reminders); emails a private link if the client booked without one. */
async function confirmedNotification(session, client, therapist) {
  const links = session.sendPortalLink ? { portal: await issuePortalLink(client, therapist) } : {};
  notify('booking.confirmed', { sessionId: String(session._id) }, { links });
}

async function applySideEffects(payment, client) {
  if (payment.purpose === 'subscription') {
    await Therapist.updateOne({ _id: payment.therapist }, { $set: { subscriptionTier: payment.tierKey, subscriptionRenewsAt: new Date(Date.now() + subscriptionPeriodDays * 86400000) } });
    return undefined;
  }
  const therapist = await Therapist.findById(payment.therapist);
  if (payment.purpose === 'session') {
    const session = await Session.findById(payment.session);
    if (!session) return flagAttention(payment._id, 'The session for this payment no longer exists. Refund needed.');

    if (session.status === 'pending_payment') {
      await Session.updateOne({ _id: session._id, status: 'pending_payment' }, { $set: { status: 'confirmed', paymentStatus: 'paid' }, $unset: { holdExpiresAt: 1 } });
      await confirmedNotification(session, client, therapist);
    } else if (session.status === 'cancelled' && session.paymentStatus === 'expired') {
      // The client paid after the hold ran out. Try to take the slot back.
      try {
        const r = await Session.updateOne({ _id: session._id, status: 'cancelled', paymentStatus: 'expired' }, { $set: { status: 'confirmed', isActive: true, paymentStatus: 'paid' }, $unset: { holdExpiresAt: 1, cancelledAt: 1 } });
        if (r.modifiedCount) await confirmedNotification(session, client, therapist);
      } catch (err) {
        if (err.code !== 11000) throw err;
        await Session.updateOne({ _id: session._id }, { $set: { paymentStatus: 'paid' } });
        await flagAttention(payment._id, 'Paid after the hold expired and the time has since been booked by someone else. Please refund.');
      }
    } else {
      await Session.updateOne({ _id: session._id }, { $set: { paymentStatus: 'paid' } });
      await flagAttention(payment._id, 'Paid for a session that was already cancelled. Please refund.');
    }
  } else if (payment.purpose === 'package') {
    const cp = await ClientPackage.findById(payment.clientPackage);
    if (!cp || cp.status === 'cancelled') return flagAttention(payment._id, 'Package no longer exists. Please refund.');
    const now = new Date();
    await ClientPackage.updateOne({ _id: cp._id, status: 'pending_payment' }, { $set: { status: 'active', activatedAt: now, expiresAt: new Date(now.getTime() + cp.validityDays * 86400000) } });
    notify('package.purchased', { clientPackageId: String(cp._id), clientId: String(client._id), clientEmail: client.email, sessions: cp.sessionsTotal });
  }
}

/** Frees time slots whose payment window has run out. Cheap; called before slot lookups and every minute. */
async function expireHolds(therapistId) {
  const now = new Date();
  const filter = { status: 'pending_payment', holdExpiresAt: { $lt: now } };
  if (therapistId) filter.therapist = therapistId;
  const stale = await Session.find(filter).select('_id').lean();
  if (!stale.length) return 0;
  const ids = stale.map((s) => s._id);
  await Session.updateMany({ _id: { $in: ids }, status: 'pending_payment' }, { $set: { status: 'cancelled', isActive: false, paymentStatus: 'expired', cancelledAt: now } });
  await Payment.updateMany({ session: { $in: ids }, status: 'created' }, { $set: { status: 'expired' } });
  return ids.length;
}

async function recordFailure(orderId, message) {
  await Payment.updateOne({ gatewayOrderId: orderId, status: { $in: ['created', 'expired'] } }, { $inc: { attempts: 1 }, $set: { lastError: String(message || 'Payment failed').slice(0, 200) } });
}

/** Handles a Razorpay webhook. `rawBody` MUST be the exact bytes received (the signature covers them). */
async function processWebhook({ rawBody, signature, eventId }) {
  const gateway = getGateway();
  if (!gateway || !gateway.verifyWebhookSignature(rawBody, signature)) throw new ApiError(400, 'Invalid webhook signature');

  const id = eventId || crypto.createHash('sha256').update(rawBody).digest('hex');
  if (await WebhookEvent.exists({ eventId: id })) return { handled: false, reason: 'duplicate' };

  let event;
  try { event = JSON.parse(rawBody.toString('utf8')); } catch (e) { throw new ApiError(400, 'Invalid webhook body'); }
  const entity = event?.payload?.payment?.entity;
  let result = { handled: false, reason: 'ignored' };

  if (entity?.order_id && ['payment.captured', 'order.paid'].includes(event.event)) {
    const payment = await Payment.findOne({ gatewayOrderId: entity.order_id });
    if (!payment) result = { handled: false, reason: 'unknown order' };
    else if (entity.amount !== payment.amountPaise) {
      await flagAttention(payment._id, `Webhook amount ${entity.amount} did not match the order amount ${payment.amountPaise}.`);
      result = { handled: false, reason: 'amount mismatch' };
    } else {
      const r = await confirmPayment({ paymentId: payment._id, gatewayPaymentId: entity.id });
      result = { handled: true, firstTime: r.firstTime };
    }
  } else if (entity?.order_id && event.event === 'payment.failed') {
    await recordFailure(entity.order_id, entity.error_description);
    result = { handled: true, reason: 'failure recorded' };
  }

  try { await WebhookEvent.create({ eventId: id, type: event.event }); } catch (e) { if (e.code !== 11000) throw e; }
  return result;
}

async function refundPayment(payment) {
  if (payment.status !== 'paid') throw new ApiError(409, 'Only paid payments can be refunded');
  const gateway = requireGateway();
  if (gateway.mode !== payment.gateway) throw new ApiError(503, `This payment was made through the ${payment.gateway} gateway, which is not active now`);

  const refund = await gateway.refund({ paymentId: payment.gatewayTransactionId, amountPaise: payment.amountPaise });
  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, status: 'paid' },
    { $set: { status: 'refunded', refundedAt: new Date(), refundId: refund.id, requiresAttention: false } },
    { returnDocument: 'after' }
  );
  if (updated?.session) await Session.updateOne({ _id: updated.session }, { $set: { paymentStatus: 'refunded' } });
  if (updated?.clientPackage) await ClientPackage.updateOne({ _id: updated.clientPackage }, { $set: { status: 'cancelled' } });
  return updated;
}

module.exports = { createOrder, confirmPayment, expireHolds, recordFailure, processWebhook, refundPayment, requireGateway };

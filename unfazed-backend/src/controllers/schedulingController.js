const Therapist = require('../models/Therapist');
const Availability = require('../models/Availability');
const Session = require('../models/Session');
const Client = require('../models/Client');
const Waitlist = require('../models/Waitlist');
const { ApiError } = require('../middleware/errorHandler');
const { computeSlots, addDays, localDate } = require('../services/slotService');
const { notify } = require('../services/notificationService');
const ClientPackage = require('../models/ClientPackage');
const Payment = require('../models/Payment');
const { resolveClient, issuePortalLink } = require('../services/clientService');
const paymentService = require('../services/paymentService');
const { paymentHoldMinutes } = require('../config/platform');

const MAX_RANGE_DAYS = 62;

async function getAvailabilityDoc(therapistId, therapistTz) {
  const doc = await Availability.findOne({ therapist: therapistId });
  return doc || new Availability({ therapist: therapistId, timezone: therapistTz || 'Asia/Kolkata' });
}

async function loadPublicTherapist(slug) {
  const therapist = await Therapist.findOne({ slug: String(slug).toLowerCase() });
  if (!therapist) throw new ApiError(404, 'This therapist page does not exist');
  return therapist;
}

/** Sessions that could clash with slots between two local dates (padded by a day each side). */
async function activeSessionsAround(therapistId, from, to, tz) {
  const { fromZonedTime } = require('date-fns-tz');
  const start = fromZonedTime(`${addDays(from, -1)}T00:00:00`, tz);
  const end = fromZonedTime(`${addDays(to, 2)}T00:00:00`, tz);
  return Session.find({ therapist: therapistId, isActive: true, startAt: { $gte: start, $lt: end } });
}

// ------------------------------------------------------------------ PUBLIC

exports.getPublicSlots = async (req, res) => {
  const therapist = await loadPublicTherapist(req.params.slug);
  const service = therapist.services.id(req.query.serviceId);
  if (!service) throw new ApiError(404, 'That session type is not offered');

  const availability = await getAvailabilityDoc(therapist._id, therapist.timezone);
  const tz = availability.timezone;
  const today = localDate(new Date(), tz);
  const from = req.query.from || today;
  const to = req.query.to || addDays(from, 30);
  const span = (new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000;
  if (span < 0 || span > MAX_RANGE_DAYS) throw new ApiError(400, `Choose a date range of up to ${MAX_RANGE_DAYS} days`);

  await paymentService.expireHolds(therapist._id);
  const sessions = await activeSessionsAround(therapist._id, from, to, tz);
  const slots = computeSlots({ availability, durationMinutes: service.durationMinutes, from, to, sessions });

  res.json({
    success: true,
    timezone: tz,
    service: { id: service._id, name: service.name, durationMinutes: service.durationMinutes, pricePaise: service.pricePaise },
    slots: slots.map((s) => ({ startAt: s.startAt.toISOString(), endAt: s.endAt.toISOString() })),
  });
};

/** Frees a slot after a failed booking attempt. */
async function releaseSession(sessionId) {
  await Session.updateOne({ _id: sessionId }, { $set: { status: 'cancelled', isActive: false, cancelledAt: new Date() } });
}

/** Atomically uses one credit from the client's soonest-expiring active package. Returns it, or null. */
async function consumePackageCredit(client, therapistId) {
  const now = new Date();
  const candidates = await ClientPackage.find({ client: client._id, therapist: therapistId, status: 'active', expiresAt: { $gt: now } }).sort({ expiresAt: 1 });
  for (const cp of candidates) {
    const used = await ClientPackage.findOneAndUpdate(
      { _id: cp._id, status: 'active', expiresAt: { $gt: now }, $expr: { $lt: ['$sessionsUsed', '$sessionsTotal'] } },
      { $inc: { sessionsUsed: 1 } },
      { returnDocument: 'after' }
    );
    if (used) return used;
  }
  return null;
}

exports.bookSession = async (req, res) => {
  const therapist = await loadPublicTherapist(req.params.slug);
  const { serviceId, startAt: startRaw, portalToken, usePackage } = req.body;

  const service = therapist.services.id(serviceId);
  if (!service) throw new ApiError(404, 'That session type is not offered');
  if (usePackage && !portalToken) throw new ApiError(400, 'Open your private link to use a package');

  await paymentService.expireHolds(therapist._id);
  const availability = await getAvailabilityDoc(therapist._id, therapist.timezone);
  const tz = availability.timezone;
  const startAt = new Date(startRaw);
  const endAt = new Date(startAt.getTime() + service.durationMinutes * 60000);

  // 1) Re-check on the server that this exact slot is open. Never trust the browser.
  const day = localDate(startAt, tz);
  const sessions = await activeSessionsAround(therapist._id, day, day, tz);
  const open = computeSlots({ availability, durationMinutes: service.durationMinutes, from: day, to: day, sessions })
    .some((s) => s.startAt.getTime() === startAt.getTime());
  if (!open) throw new ApiError(409, 'Sorry, that time was just taken or is not available. Please pick another');

  // 2) Who is booking?
  const { client, newPortalToken } = await resolveClient({ therapist, portalToken, clientInput: req.body.client });
  const clientTimezone = req.body.client?.timezone || client.timezone;

  // 3) How much is due now? Always worked out on the server from the therapist's own fee and advance setting.
  const advanceBps = therapist.billing?.advanceBps ?? 10000;
  const amountDue = usePackage ? 0 : Math.round((service.pricePaise * advanceBps) / 10000);
  const needsPayment = amountDue > 0;
  if (needsPayment) paymentService.requireGateway(); // fail early, before holding a slot

  // 4) Create the session. The unique lock keys make the database reject any overlap,
  //    even if two people click "Book" in the same millisecond.
  let session;
  try {
    session = await Session.create({
      therapist: therapist._id,
      client: client._id,
      service: { serviceId: service._id, name: service.name, durationMinutes: service.durationMinutes, pricePaise: service.pricePaise },
      startAt,
      endAt,
      bufferMinutes: availability.bufferMinutes,
      clientTimezone,
      sendPortalLink: !portalToken,
      status: needsPayment ? 'pending_payment' : 'confirmed',
      paymentStatus: needsPayment ? 'pending' : 'not_required',
      holdExpiresAt: needsPayment ? new Date(Date.now() + paymentHoldMinutes * 60000) : undefined,
      lockKeys: Session.buildLockKeys(therapist._id, startAt, endAt, availability.bufferMinutes),
    });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'Sorry, that time was just taken. Please pick another');
    throw err;
  }

  // 5a) Paying with a package credit
  let usedPackage = null;
  if (usePackage) {
    usedPackage = await consumePackageCredit(client, therapist._id);
    if (!usedPackage) {
      await releaseSession(session._id);
      throw new ApiError(409, 'You have no package sessions left, or your package has expired');
    }
    await Session.updateOne({ _id: session._id }, { $set: { package: usedPackage._id } });
  }

  // 5b) Paying now: create the gateway order
  let order = null;
  if (needsPayment) {
    try {
      order = await paymentService.createOrder({
        therapist, client, purpose: 'session', amountPaise: amountDue, session,
        description: `${service.name} (${service.durationMinutes} min)${advanceBps < 10000 ? ' - advance' : ''}`,
      });
    } catch (err) {
      await releaseSession(session._id);
      throw err;
    }
  } else {
    const links = session.sendPortalLink ? { portal: await issuePortalLink(client, therapist) } : {};
    notify('booking.confirmed', { sessionId: String(session._id) }, { links });
  }

  res.status(201).json({
    success: true,
    session: {
      id: session._id,
      startAt: session.startAt,
      endAt: session.endAt,
      service: { name: service.name, durationMinutes: service.durationMinutes, pricePaise: service.pricePaise },
      status: session.status,
      holdExpiresAt: session.holdExpiresAt || null,
    },
    payment: order ? { required: true, paymentId: order.payment._id, receiptToken: order.receiptToken, amountPaise: amountDue, checkout: order.checkout } : { required: false },
    usedPackage: usedPackage ? usedPackage.toSafe() : null,
    intakeToken: newPortalToken, // null for returning clients
    intakeCompleted: Boolean(client.intake && client.intake.submittedAt),
    therapist: { name: therapist.name, slug: therapist.slug },
  });
};

exports.joinWaitlist = async (req, res) => {
  const therapist = await loadPublicTherapist(req.params.slug);
  const service = therapist.services.id(req.body.serviceId);
  if (!service) throw new ApiError(404, 'That session type is not offered');

  const email = req.body.email.toLowerCase();
  const existing = await Waitlist.findOne({ therapist: therapist._id, email, serviceId: service._id, status: 'waiting' });
  if (!existing) {
    await Waitlist.create({
      therapist: therapist._id,
      name: req.body.name,
      email,
      phone: req.body.phone || '',
      serviceId: service._id,
      serviceName: service.name,
      durationMinutes: service.durationMinutes,
      note: req.body.note || '',
    });
  }
  res.status(201).json({ success: true, message: "You are on the waitlist. We will email you if a time opens up." });
};

// ------------------------------------------------------------------ THERAPIST

exports.getAvailability = async (req, res) => {
  const doc = await getAvailabilityDoc(req.therapist._id, req.therapist.timezone);
  res.json({ success: true, availability: doc.toObject() });
};

exports.updateAvailability = async (req, res) => {
  const fields = ['timezone', 'weeklyTemplate', 'overrides', 'bufferMinutes', 'slotStepMinutes', 'minNoticeHours', 'maxAdvanceDays'];
  const update = {};
  fields.forEach((f) => { if (req.body[f] !== undefined) update[f] = req.body[f]; });
  const doc = await Availability.findOneAndUpdate(
    { therapist: req.therapist._id },
    { $set: update, $setOnInsert: { therapist: req.therapist._id } },
    { returnDocument: 'after', upsert: true, runValidators: true }
  );
  res.json({ success: true, availability: doc.toObject() });
};

exports.listSessions = async (req, res) => {
  const filter = { therapist: req.therapist._id };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.from || req.query.to) {
    filter.startAt = {};
    if (req.query.from) filter.startAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.startAt.$lt = new Date(req.query.to);
  }
  const sessions = await Session.find(filter).sort({ startAt: 1 }).limit(1000).populate('client', 'name email phone');
  res.json({
    success: true,
    sessions: sessions.map((s) => ({
      id: s._id,
      startAt: s.startAt,
      endAt: s.endAt,
      status: s.status,
      paymentStatus: s.paymentStatus,
      holdExpiresAt: s.holdExpiresAt,
      service: s.service,
      client: s.client ? { id: s.client._id, name: s.client.name, email: s.client.email, phone: s.client.phone } : null,
    })),
  });
};

exports.updateSessionStatus = async (req, res) => {
  const { status } = req.body;
  // therapist: req.therapist._id makes sure nobody can touch another therapist's session.
  const session = await Session.findOne({ _id: req.params.id, therapist: req.therapist._id });
  if (!session) throw new ApiError(404, 'Session not found');
  if (!['confirmed', 'pending_payment'].includes(session.status)) throw new ApiError(409, `This session is already ${session.status.replace('_', ' ')}`);
  if (status !== 'cancelled' && session.status !== 'confirmed') throw new ApiError(409, 'This session is waiting for payment. You can cancel it, but not complete it');
  if (['completed', 'no_show'].includes(status) && session.startAt > new Date()) {
    throw new ApiError(400, 'You can mark a session completed or no-show only after it has started');
  }

  const wasPending = session.status === 'pending_payment';
  session.status = status;
  if (status === 'cancelled') {
    session.cancelledAt = new Date();
    session.isActive = false; // releases the slot
  }
  await session.save();

  if (status === 'cancelled') {
    // Give a used package credit back, and stop an unpaid order from lingering.
    if (session.package) await ClientPackage.updateOne({ _id: session.package, sessionsUsed: { $gt: 0 } }, { $inc: { sessionsUsed: -1 } });
    if (wasPending) await Payment.updateMany({ session: session._id, status: 'created' }, { $set: { status: 'expired' } });
    notify('session.cancelled', { sessionId: String(session._id) });
    await notifyWaitlist(session);
  }
  res.json({ success: true, session: { id: session._id, status: session.status }, refundSuggested: status === 'cancelled' && session.paymentStatus === 'paid' });
};

/** When a slot frees up, tell waiting people whose session type fits (stubbed notification). */
async function notifyWaitlist(session) {
  const waiting = await Waitlist.find({
    therapist: session.therapist,
    status: 'waiting',
    durationMinutes: { $lte: session.service.durationMinutes },
  });
  for (const entry of waiting) {
    notify('waitlist.slot_opened', { waitlistId: String(entry._id), email: entry.email, startAt: session.startAt, therapistId: String(session.therapist) });
    entry.status = 'notified';
    entry.notifiedAt = new Date();
    await entry.save();
  }
}

exports.listWaitlist = async (req, res) => {
  const entries = await Waitlist.find({ therapist: req.therapist._id, status: { $ne: 'removed' } }).sort({ createdAt: -1 });
  res.json({ success: true, entries });
};

exports.removeWaitlistEntry = async (req, res) => {
  const entry = await Waitlist.findOneAndUpdate({ _id: req.params.id, therapist: req.therapist._id }, { status: 'removed' }, { returnDocument: 'after' });
  if (!entry) throw new ApiError(404, 'Waitlist entry not found');
  res.json({ success: true });
};

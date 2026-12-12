/**
 * Centralised notification hub. Business code only ever calls:
 *
 *     notify('booking.confirmed', { sessionId, ... }, { links })
 *
 * This file decides WHO is told, WHAT they are told, and through WHICH channel:
 *   - email    : Nodemailer when SMTP_* is configured, otherwise logged ("logged" status) through the same code path
 *   - whatsapp : a stub driver (queue + log). Real WhatsApp Business API access needs business approval
 *   - reminders: stored as "scheduled" rows and sent by a worker (processDue)
 * Every message is saved in the Notification collection (the log/queue).
 * Private links (passed in `links`) are used in the message but never stored in the log.
 * A failure to notify NEVER breaks the booking/payment that triggered it.
 */
const nodemailer = require('nodemailer');
const { formatInTimeZone } = require('date-fns-tz');
const Notification = require('../models/Notification');
const Session = require('../models/Session');
const Client = require('../models/Client');
const Therapist = require('../models/Therapist');
const Payment = require('../models/Payment');
const cfg = require('../config/notifications');

const sent = []; // in-memory event log, handy for tests
const pending = new Set();

const front = () => (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0];
const rupees = (paise) => `Rs ${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const when = (date, tz) => `${formatInTimeZone(date, tz || 'Asia/Kolkata', "EEE, d MMM yyyy 'at' h:mm a")} (${(tz || 'Asia/Kolkata').replace('_', ' ')})`;
const quiet = () => process.env.NODE_ENV === 'test';

// ------------------------------------------------------------------ drivers
let transport;
function emailTransport() {
  if (!transport) {
    transport = process.env.SMTP_HOST
      ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 587, auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined })
      : nodemailer.createTransport({ jsonTransport: true }); // builds the message but delivers nowhere
  }
  return transport;
}
const emailDriver = {
  async send({ to, subject, text }) {
    const info = await emailTransport().sendMail({ from: process.env.EMAIL_FROM || 'Unfazed <no-reply@unfazed.in>', to, subject, text });
    return { status: process.env.SMTP_HOST ? 'sent' : 'logged', providerId: info.messageId };
  },
};
const whatsappStub = {
  async send({ to, text }) {
    if (!quiet()) console.log(`[whatsapp:stub] to ${to}: ${text.slice(0, 80)}...`);
    return { status: 'logged', providerId: `stub_${Date.now()}` };
  },
};
const drivers = { email: emailDriver, whatsapp: whatsappStub };

// ------------------------------------------------------------------ delivery
async function deliver(doc, { text } = {}) {
  try {
    const result = await drivers[doc.channel].send({ to: doc.to, subject: doc.subject, text: text ?? doc.body });
    await Notification.updateOne({ _id: doc._id }, { $set: { status: result.status, sentAt: new Date(), providerId: result.providerId } });
  } catch (err) {
    await Notification.updateOne({ _id: doc._id }, { $set: { status: 'failed', error: String(err.message).slice(0, 200) } });
  }
}

/**
 * Stores one message and delivers it now, or leaves it scheduled.
 * `fullText` is what is actually sent (may contain a private link); `body` is what is stored.
 */
async function dispatch(msg) {
  const channels = msg.channels || ['email'];
  for (const channel of channels) {
    const to = channel === 'email' ? msg.email : msg.phone;
    if (!to) continue; // e.g. no phone number: skip WhatsApp quietly
    const dedupeKey = msg.dedupe ? `${msg.dedupe}:${channel}` : undefined;
    const later = msg.sendAt && msg.sendAt > new Date();
    let doc;
    try {
      doc = await Notification.create({
        therapist: msg.therapist, client: msg.client, session: msg.session, event: msg.event, channel,
        recipientRole: msg.role, to, subject: msg.subject, body: msg.body, dedupeKey,
        status: later ? 'scheduled' : channel === 'whatsapp' ? 'queued' : 'processing', sendAt: msg.sendAt,
      });
    } catch (err) {
      if (err.code === 11000) continue; // already created for this event: never send twice
      throw err;
    }
    if (!later) await deliver(doc, { text: msg.fullText });
  }
}

// ------------------------------------------------------------------ message builders (one per event)
async function loadSession(id) {
  const session = await Session.findById(id);
  if (!session) return null;
  const [client, therapist] = await Promise.all([Client.findById(session.client), Therapist.findById(session.therapist)]);
  return client && therapist ? { session, client, therapist } : null;
}

const handlers = {
  async 'booking.confirmed'(d, { links = {} }) {
    const ctx = await loadSession(d.sessionId);
    if (!ctx) return [];
    const { session, client, therapist } = ctx;
    const base = { therapist: therapist._id, client: client._id, session: session._id };
    const at = when(session.startAt, session.clientTimezone);
    const sess = `${session.service.name} (${session.service.durationMinutes} min)`;
    const linkLine = links.portal ? `\nYour private client page: ${links.portal}` : '';
    const body = `Hi ${client.name.split(' ')[0]}, your session is confirmed.\n${sess} with ${therapist.name}\n${at}`;
    const out = [
      { ...base, event: 'booking.confirmed', role: 'client', email: client.email, phone: client.phone, channels: ['email', 'whatsapp'], subject: `Session confirmed: ${at}`, body: `${body}${links.portal ? '\nYour private client page: [private link]' : ''}`, fullText: `${body}${linkLine}`, dedupe: `booking:${session._id}:client` },
      { ...base, event: 'booking.confirmed', role: 'therapist', email: therapist.email, channels: ['email'], subject: `New booking: ${client.name}`, body: `${client.name} booked ${sess} on ${when(session.startAt, therapist.timezone)}.`, dedupe: `booking:${session._id}:therapist` },
    ];
    // 24-hour reminder and post-session follow-up, stored now and sent by the worker
    const remindAt = new Date(session.startAt.getTime() - cfg.reminderHoursBefore * 3600000);
    if (remindAt > new Date()) {
      out.push({ ...base, event: 'reminder.24h', role: 'client', email: client.email, phone: client.phone, channels: ['email', 'whatsapp'], sendAt: remindAt, subject: `Reminder: your session is tomorrow`, body: `Reminder: ${sess} with ${therapist.name} on ${at}.`, dedupe: `reminder:${session._id}` });
    }
    const followAt = new Date(session.endAt.getTime() + cfg.followUpDelayMinutes * 60000);
    out.push({ ...base, event: 'followup.post_session', role: 'client', email: client.email, phone: client.phone, channels: ['email', 'whatsapp'], sendAt: followAt, subject: `How did your session go?`, body: `Thank you for your session with ${therapist.name}. Book your next one any time: ${front()}/${therapist.slug}/book`, dedupe: `followup:${session._id}` });
    return out;
  },

  async 'session.cancelled'(d) {
    // stop reminders that have not been sent yet
    await Notification.updateMany({ session: d.sessionId, status: 'scheduled' }, { $set: { status: 'cancelled' } });
    const ctx = await loadSession(d.sessionId);
    if (!ctx) return [];
    const { session, client, therapist } = ctx;
    return [{ therapist: therapist._id, client: client._id, session: session._id, event: 'session.cancelled', role: 'client', email: client.email, phone: client.phone, channels: ['email', 'whatsapp'], subject: 'Your session was cancelled', body: `Your session with ${therapist.name} on ${when(session.startAt, session.clientTimezone)} was cancelled. You can rebook at ${front()}/${therapist.slug}/book`, dedupe: `cancel:${session._id}` }];
  },

  async 'payment.captured'(d) {
    const payment = await Payment.findById(d.paymentId);
    if (!payment) return [];
    const therapist = await Therapist.findById(payment.therapist);
    if (payment.purpose === 'subscription') {
      return [{ therapist: therapist._id, event: 'payment.captured', role: 'therapist', email: therapist.email, channels: ['email'], subject: 'Plan payment received', body: `We received ${rupees(payment.amountPaise)} for your ${payment.description}. Thank you.`, dedupe: `payment:${payment._id}` }];
    }
    const client = await Client.findById(payment.client);
    return [{ therapist: therapist._id, client: client._id, session: payment.session, event: 'payment.captured', role: 'client', email: client.email, phone: client.phone, channels: ['email', 'whatsapp'], subject: `Payment received: ${rupees(payment.amountPaise)}`, body: `We received ${rupees(payment.amountPaise)} for ${payment.description}. Invoice ${payment.invoiceNumber || ''}.`, dedupe: `payment:${payment._id}` }];
  },

  async 'package.purchased'(d) {
    const client = await Client.findOne({ email: d.clientEmail, _id: d.clientId }).catch(() => null) || (d.clientId ? await Client.findById(d.clientId) : null);
    if (!client) return [];
    return [{ therapist: client.therapist, client: client._id, event: 'package.purchased', role: 'client', email: client.email, phone: client.phone, channels: ['email', 'whatsapp'], subject: 'Your session package is active', body: `Your package of ${d.sessions} sessions is ready to use.`, dedupe: `package:${d.clientPackageId}` }];
  },

  async 'waitlist.slot_opened'(d) {
    const therapist = d.therapistId ? await Therapist.findById(d.therapistId) : null;
    const link = therapist ? `${front()}/${therapist.slug}/book` : front();
    return [{ therapist: therapist?._id, event: 'waitlist.slot_opened', role: 'waitlist', email: d.email, channels: ['email'], subject: 'A time has opened up', body: `A time you were waiting for is free again: ${when(new Date(d.startAt), 'Asia/Kolkata')}. Book it before someone else does: ${link}` }];
  },

  async 'client.portal_link_issued'(d, { links = {} }) {
    const client = await Client.findById(d.clientId);
    if (!client || !links.portal) return [];
    const therapist = await Therapist.findById(client.therapist);
    return [{ therapist: therapist._id, client: client._id, event: 'client.portal_link_issued', role: 'client', email: client.email, channels: ['email'], subject: `Your private page with ${therapist.name}`, body: 'Here is your private client page link: [private link]', fullText: `Here is your private client page link: ${links.portal}\nKeep it to yourself. It gives access to your sessions, invoices and shared notes.` }];
  },

  async 'lead.received'(d) {
    const therapist = await Therapist.findById(d.therapistId);
    if (!therapist) return [];
    return [{ therapist: therapist._id, event: 'lead.received', role: 'therapist', email: therapist.email, channels: ['email'], subject: `New enquiry from ${d.name}`, body: `${d.name} (${d.email}) sent you an enquiry. Open Leads in your dashboard to reply.`, dedupe: `lead:${d.leadId}:therapist` }];
  },

  async 'lead.confirmation'(d) {
    const therapist = d.therapistId ? await Therapist.findById(d.therapistId) : null;
    return [{ therapist: therapist?._id, event: 'lead.confirmation', role: 'lead', email: d.email, channels: ['email'], subject: 'We got your message', body: therapist ? `Thanks ${d.name}. ${therapist.name} will get back to you soon. You can also book directly: ${front()}/${therapist.slug}/book` : `Thanks ${d.name}. We will match you with a therapist and be in touch.`, dedupe: `lead:${d.leadId}:lead` }];
  },

  async 'chat.message'(d) {
    // Only email if they are away, and at most once per conversation per throttle window.
    // The unique dedupe key is bucketed by time, so even two simultaneous messages produce ONE email.
    const bucket = Math.floor(Date.now() / (cfg.chatEmailThrottleMinutes * 60000));
    const [therapist, client] = await Promise.all([Therapist.findById(d.therapistId), Client.findById(d.clientId)]);
    if (!therapist || !client) return [];
    const toTherapist = d.to === 'therapist';
    return [{ therapist: therapist._id, client: client._id, event: 'chat.message', role: d.to, email: toTherapist ? therapist.email : client.email, channels: ['email'], subject: toTherapist ? `New message from ${client.name}` : `New message from ${therapist.name}`, body: toTherapist ? `${client.name} sent you a message. Open Messages in your dashboard to reply.` : `${therapist.name} sent you a message. Open your private client page to read it.`, dedupe: `chat:${therapist._id}:${client._id}:${d.to}:${bucket}` }];
  },

  async 'entitlement.limit_reached'(d) {
    const therapist = await Therapist.findById(d.therapistId);
    if (!therapist) return [];
    const day = new Date().toISOString().slice(0, 10);
    return [{ therapist: therapist._id, event: 'entitlement.limit_reached', role: 'therapist', email: therapist.email, channels: ['email'], subject: 'You have reached a plan limit', body: `Someone tried to become a new client but your plan's active client limit is reached. Upgrade your plan or mark clients inactive to make room.`, dedupe: `limit:${therapist._id}:${day}` }];
  },
};

// ------------------------------------------------------------------ public API
/**
 * Fire-and-forget. Returns a promise that never rejects. `links` carries private links that must not be stored.
 */
function notify(event, data = {}, options = {}) {
  sent.push({ event, data, at: new Date().toISOString() });
  if (sent.length > 300) sent.shift();
  if (!quiet()) console.log(`[notify] ${event}`, JSON.stringify(data));

  const job = (async () => {
    const handler = handlers[event];
    if (!handler) return;
    const messages = await handler(data, options);
    for (const m of messages) await dispatch(m);
  })().catch((err) => { if (!quiet()) console.error(`[notify] ${event} failed:`, err.message); });

  pending.add(job);
  job.finally(() => pending.delete(job));
  return job;
}

/** Waits for all in-flight notifications (used by tests and graceful shutdown). */
async function idle() {
  while (pending.size) await Promise.all([...pending]);
}

/** Sends scheduled reminders that are due. Safe to run from several workers: each row is claimed atomically. */
async function processDue(now = new Date()) {
  let count = 0;
  for (;;) {
    const doc = await Notification.findOneAndUpdate({ status: 'scheduled', sendAt: { $lte: now } }, { $set: { status: 'processing' } }, { sort: { sendAt: 1 }, returnDocument: 'after' });
    if (!doc) break;
    // Skip if the session was cancelled (or the client no-showed) in the meantime.
    const session = doc.session ? await Session.findById(doc.session) : null;
    const okStates = doc.event === 'reminder.24h' ? ['confirmed'] : ['confirmed', 'completed'];
    if (session && !okStates.includes(session.status)) {
      await Notification.updateOne({ _id: doc._id }, { $set: { status: 'skipped', error: `session is ${session.status}` } });
    } else {
      if (doc.channel === 'whatsapp') await Notification.updateOne({ _id: doc._id }, { $set: { status: 'queued' } });
      await deliver(doc);
      count += 1;
    }
  }
  return count;
}

function startWorker() {
  const timer = setInterval(() => processDue().catch((e) => console.error('[notify worker]', e.message)), cfg.workerIntervalMs);
  timer.unref();
  return timer;
}

module.exports = { notify, idle, processDue, startWorker, _sent: sent, _drivers: drivers };

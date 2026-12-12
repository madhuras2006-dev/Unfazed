const Client = require('../models/Client');
const Therapist = require('../models/Therapist');
const Session = require('../models/Session');
const Consent = require('../models/Consent');
const consentConfig = require('../config/consent');
const { ApiError } = require('../middleware/errorHandler');
const { hashToken } = require('../utils/tokens');
const ClientPackage = require('../models/ClientPackage');
const Payment = require('../models/Payment');
const Package = require('../models/Package');
const { listSharedForClient } = require('../services/noteService');
const Message = require('../models/Message');
const { serialize: serializeMessage } = require('../sockets/chatSocket');
const { generateInvoicePdf } = require('../services/invoiceService');

/** The client proves who they are with the secret link token. Nothing else is trusted. */
async function clientFromToken(token) {
  const client = await Client.findOne({ portalTokenHash: hashToken(token) });
  if (!client) throw new ApiError(404, 'This link is not valid. Please ask your therapist for a new one');
  return client;
}

exports.getPortal = async (req, res) => {
  const client = await clientFromToken(req.params.token);
  const therapist = await Therapist.findById(client.therapist);
  const upcoming = await Session.find({ client: client._id, status: 'confirmed', startAt: { $gte: new Date() } }).sort({ startAt: 1 }).limit(10);

  res.json({
    success: true,
    client: { name: client.name, email: client.email, intakeCompleted: Boolean(client.intake && client.intake.submittedAt), timezone: client.timezone },
    therapist: { name: therapist.name, slug: therapist.slug, title: therapist.title },
    consent: { type: consentConfig.type, version: consentConfig.version, text: consentConfig.text },
    packages: (await ClientPackage.find({ client: client._id, status: 'active' }).sort({ expiresAt: 1 }))
      .filter((cp) => cp.effectiveStatus() === 'active') // hides expired and used-up packages
      .map((cp) => cp.toSafe()),
    upcomingSessions: upcoming.map((s) => ({ id: s._id, startAt: s.startAt, endAt: s.endAt, service: { name: s.service.name, durationMinutes: s.service.durationMinutes } })),
  });
};

exports.submitIntake = async (req, res) => {
  const client = await clientFromToken(req.params.token);
  const b = req.body;

  client.intake = {
    submittedAt: new Date(),
    demographics: {
      dateOfBirth: b.demographics.dateOfBirth || undefined,
      gender: b.demographics.gender,
      occupation: b.demographics.occupation,
      city: b.demographics.city,
      emergencyContactName: b.demographics.emergencyContactName,
      emergencyContactPhone: b.demographics.emergencyContactPhone,
    },
    presentingConcern: b.presentingConcern,
    history: {
      previousTherapy: Boolean(b.history?.previousTherapy),
      previousTherapyDetails: b.history?.previousTherapyDetails,
      medications: b.history?.medications,
      medicalHistory: b.history?.medicalHistory,
      familyHistory: b.history?.familyHistory,
    },
  };
  if (b.phone) client.phone = b.phone;
  await client.save();

  // Append-only audit record. The timestamp comes from the server clock.
  await Consent.create({
    therapist: client.therapist,
    client: client._id,
    type: consentConfig.type,
    version: consentConfig.version,
    text: consentConfig.text,
    accepted: true,
    acceptedAt: new Date(),
    ipAddress: req.ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
  });

  res.status(201).json({ success: true, message: 'Thank you. Your intake form and consent have been saved.' });
};

// Shared notes only. listSharedForClient forces type "shared" and uses the client serializer.
exports.listNotes = async (req, res) => {
  const client = await clientFromToken(req.params.token);
  res.json({ success: true, notes: await listSharedForClient(client._id) });
};

exports.listPayments = async (req, res) => {
  const client = await clientFromToken(req.params.token);
  const payments = await Payment.find({ client: client._id, status: { $in: ['paid', 'refunded'] } }).sort({ paidAt: -1 }).limit(100);
  res.json({ success: true, payments: payments.map((p) => ({ id: p._id, description: p.description, amountPaise: p.amountPaise, status: p.status, paidAt: p.paidAt, invoiceNumber: p.invoiceNumber })) });
};

exports.downloadInvoice = async (req, res) => {
  const client = await clientFromToken(req.params.token);
  const payment = await Payment.findOne({ _id: req.params.paymentId, client: client._id, status: { $in: ['paid', 'refunded'] } });
  if (!payment || !payment.invoiceNumber) throw new ApiError(404, 'Invoice not found');
  const therapist = await Therapist.findById(payment.therapist);
  const pdf = await generateInvoicePdf({ payment, therapist });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${payment.invoiceNumber}.pdf"`, 'Cache-Control': 'private, no-store' });
  res.send(pdf);
};

exports.listOffers = async (req, res) => {
  const client = await clientFromToken(req.params.token);
  const packages = await Package.find({ therapist: client.therapist, active: true }).sort({ sessionCount: 1 });
  res.json({ success: true, packages: packages.map((p) => ({ id: p._id, name: p.name, sessionCount: p.sessionCount, perSessionPricePaise: p.perSessionPricePaise, totalPricePaise: p.totalPricePaise, validityDays: p.validityDays })) });
};

// The client's own conversation with their therapist (new messages arrive over the socket).
exports.listMessages = async (req, res) => {
  const client = await clientFromToken(req.params.token);
  const messages = await Message.find({ therapist: client.therapist, client: client._id }).sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, messages: messages.reverse().map(serializeMessage) });
};

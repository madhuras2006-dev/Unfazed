const Lead = require('../models/Lead');
const Client = require('../models/Client');
const Therapist = require('../models/Therapist');
const { ApiError } = require('../middleware/errorHandler');
const { distributeLead } = require('../services/leadDistributionService');
const { assertAccess } = require('../services/entitlementService');
const { notify } = require('../services/notificationService');
const { generateToken, hashToken } = require('../utils/tokens');

const DAY = 86400000;

async function createLead({ source, therapist, body }) {
  // The same person asking the same therapist again within a day is treated as one enquiry.
  if (therapist) {
    const dup = await Lead.findOne({ therapist: therapist._id, email: body.email.toLowerCase(), createdAt: { $gte: new Date(Date.now() - DAY) } });
    if (dup) return dup;
  }
  return Lead.create({
    source, therapist: therapist?._id, name: body.name, email: body.email, phone: body.phone || '',
    message: body.message || '', language: body.language || '', concern: body.concern || '',
    assignedAt: therapist ? new Date() : undefined,
  });
}

/** PUBLIC: "Get in touch" on one therapist's page. */
exports.createProfileLead = async (req, res) => {
  const therapist = await Therapist.findOne({ slug: String(req.params.slug).toLowerCase() });
  if (!therapist) throw new ApiError(404, 'This therapist page does not exist');
  const lead = await createLead({ source: 'profile', therapist, body: req.body });
  notify('lead.received', { therapistId: String(therapist._id), leadId: String(lead._id), name: lead.name, email: lead.email });
  notify('lead.confirmation', { therapistId: String(therapist._id), leadId: String(lead._id), name: lead.name, email: lead.email });
  res.status(201).json({ success: true, message: `Thank you. ${therapist.name} will get back to you soon.` });
};

/** PUBLIC: "Find me a therapist" on the Unfazed home page. Distributed by service, not chosen by the visitor. */
exports.createPlatformLead = async (req, res) => {
  const lead = await createLead({ source: 'platform', therapist: null, body: req.body });
  await distributeLead(lead);
  const therapist = lead.therapist ? await Therapist.findById(lead.therapist).select('name slug') : null;
  if (therapist) notify('lead.received', { therapistId: String(therapist._id), leadId: String(lead._id), name: lead.name, email: lead.email });
  notify('lead.confirmation', { therapistId: therapist ? String(therapist._id) : undefined, leadId: String(lead._id), name: lead.name, email: lead.email });
  res.status(201).json({
    success: true,
    matched: Boolean(therapist),
    therapist: therapist ? { name: therapist.name, slug: therapist.slug } : null,
    message: therapist ? `We matched you with ${therapist.name}.` : 'Thank you. We will look for a therapist and email you.',
  });
};

exports.listLeads = async (req, res) => {
  const filter = { therapist: req.therapist._id };
  if (req.query.status) filter.status = req.query.status;
  const leads = await Lead.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, leads });
};

exports.updateLead = async (req, res) => {
  const lead = await Lead.findOneAndUpdate({ _id: req.params.id, therapist: req.therapist._id }, { status: req.body.status }, { returnDocument: 'after' });
  if (!lead) throw new ApiError(404, 'Enquiry not found');
  res.json({ success: true, lead });
};

/** Turns an enquiry into a client (subject to the active-client allowance) and returns their private intake link. */
exports.convertLead = async (req, res) => {
  const lead = await Lead.findOne({ _id: req.params.id, therapist: req.therapist._id });
  if (!lead) throw new ApiError(404, 'Enquiry not found');
  if (lead.client) throw new ApiError(409, 'This enquiry is already a client');
  if (await Client.exists({ therapist: req.therapist._id, email: lead.email })) throw new ApiError(409, 'You already have a client with this email');
  await assertAccess(req.therapist._id, 'activeClients');
  const token = generateToken();
  const client = await Client.create({ therapist: req.therapist._id, name: lead.name, email: lead.email, phone: lead.phone, timezone: req.therapist.timezone, portalTokenHash: [hashToken(token)] });
  lead.client = client._id; lead.status = 'converted';
  await lead.save();
  res.status(201).json({ success: true, client: client.toSafe(), intakeToken: token });
};

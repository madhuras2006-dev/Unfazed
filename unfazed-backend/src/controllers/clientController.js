const Client = require('../models/Client');
const Session = require('../models/Session');
const Consent = require('../models/Consent');
const Payment = require('../models/Payment');
const ClientPackage = require('../models/ClientPackage');
const { ApiError } = require('../middleware/errorHandler');
const { generateToken, hashToken } = require('../utils/tokens');
const { escapeRegex } = require('../utils/time');
const { notify } = require('../services/notificationService');
const { assertAccess } = require('../services/entitlementService');

const SORTS = {
  name: { nameLower: 1 },
  lastSession: { lastSessionAt: -1 },
  nextSession: { nextSessionAt: 1 },
  createdAt: { createdAt: -1 },
  sessions: { sessionCount: -1 },
};

/** Looks up a client, but only if it belongs to the logged-in therapist. */
async function findOwnClient(req) {
  const client = await Client.findOne({ _id: req.params.id, therapist: req.therapist._id });
  if (!client) throw new ApiError(404, 'Client not found');
  return client;
}

exports.listClients = async (req, res) => {
  const { search, status, tag, sort = 'name', order } = req.query;
  const match = { therapist: req.therapist._id };
  if (status) match.status = status;
  if (tag) match.tags = tag;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    match.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }
  const sortStage = { ...(SORTS[sort] || SORTS.name) };
  if (order) { const key = Object.keys(sortStage)[0]; sortStage[key] = order === 'desc' ? -1 : 1; }

  const now = new Date();
  const clients = await Client.aggregate([
    { $match: match },
    {
      $lookup: {
        from: 'sessions',
        let: { cid: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$client', '$$cid'] }, status: { $nin: ['cancelled', 'pending_payment'] } } },
          {
            $group: {
              _id: null,
              sessionCount: { $sum: 1 },
              lastSessionAt: { $max: { $cond: [{ $lt: ['$startAt', now] }, '$startAt', null] } },
              nextSessionAt: { $min: { $cond: [{ $and: [{ $gte: ['$startAt', now] }, { $eq: ['$status', 'confirmed'] }] }, '$startAt', null] } },
            },
          },
        ],
        as: 'stats',
      },
    },
    { $unwind: { path: '$stats', preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        sessionCount: { $ifNull: ['$stats.sessionCount', 0] },
        lastSessionAt: '$stats.lastSessionAt',
        nextSessionAt: '$stats.nextSessionAt',
        nameLower: { $toLower: '$name' },
        intakeCompleted: { $cond: [{ $ifNull: ['$intake.submittedAt', false] }, true, false] },
      },
    },
    { $sort: { ...sortStage, _id: 1 } },
    { $limit: 500 },
    { $project: { name: 1, email: 1, phone: 1, status: 1, tags: 1, timezone: 1, createdAt: 1, sessionCount: 1, lastSessionAt: 1, nextSessionAt: 1, intakeCompleted: 1 } },
  ]);

  const allTags = await Client.distinct('tags', { therapist: req.therapist._id });
  res.json({ success: true, clients: clients.map((c) => ({ ...c, id: c._id })), tags: allTags.sort() });
};

exports.createClient = async (req, res) => {
  const email = req.body.email.toLowerCase();
  if (await Client.exists({ therapist: req.therapist._id, email })) {
    throw new ApiError(409, 'You already have a client with this email');
  }
  const token = generateToken();
  const client = await Client.create({
    therapist: req.therapist._id,
    name: req.body.name,
    email,
    phone: req.body.phone || '',
    timezone: req.body.timezone || req.therapist.timezone,
    tags: req.body.tags || [],
    portalTokenHash: hashToken(token),
  });
  res.status(201).json({ success: true, client: client.toSafe(), intakeToken: token });
};

exports.getClient = async (req, res) => {
  const client = await findOwnClient(req);
  const [payments, packages] = await Promise.all([
    Payment.find({ client: client._id, therapist: req.therapist._id, status: { $in: ['paid', 'refunded', 'created'] } }).sort({ createdAt: -1 }).limit(100),
    ClientPackage.find({ client: client._id, therapist: req.therapist._id, status: { $ne: 'pending_payment' } }).sort({ createdAt: -1 }),
  ]);
  const [sessions, consents] = await Promise.all([
    Session.find({ client: client._id, therapist: req.therapist._id }).sort({ startAt: -1 }).limit(200),
    Consent.find({ client: client._id, therapist: req.therapist._id }).sort({ acceptedAt: -1 }).select('-text'),
  ]);
  res.json({
    success: true,
    client: client.toSafe(),
    sessions: sessions.map((s) => ({ id: s._id, startAt: s.startAt, endAt: s.endAt, status: s.status, paymentStatus: s.paymentStatus, service: s.service })),
    payments: payments.map((p) => ({ id: p._id, description: p.description, amountPaise: p.amountPaise, platformFeePaise: p.platformFeePaise, netAmountPaise: p.netAmountPaise, status: p.status, paidAt: p.paidAt, invoiceNumber: p.invoiceNumber, requiresAttention: p.requiresAttention, createdAt: p.createdAt })),
    packages: packages.map((cp) => cp.toSafe()),
    consents: consents.map((c) => ({ id: c._id, type: c.type, version: c.version, accepted: c.accepted, acceptedAt: c.acceptedAt, ipAddress: c.ipAddress })),
  });
};

exports.updateClient = async (req, res) => {
  const client = await findOwnClient(req);
  // Re-activating a client uses up a slot of the active-client allowance.
  if (req.body.status === 'active' && client.status === 'inactive') await assertAccess(req.therapist._id, 'activeClients');
  ['name', 'phone', 'status', 'tags', 'timezone'].forEach((f) => { if (req.body[f] !== undefined) client[f] = req.body[f]; });
  await client.save();
  res.json({ success: true, client: client.toSafe() });
};

/** Issues a fresh intake/portal link (the old one stops working). */
exports.regenerateLink = async (req, res) => {
  const client = await findOwnClient(req);
  const token = generateToken();
  client.portalTokenHash = [hashToken(token)]; // replaces ALL older links
  await client.save();
  if (req.body.email) {
    notify('client.portal_link_issued', { clientId: String(client._id) }, { links: { portal: `${(process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0]}/${req.therapist.slug}/portal/${token}` } });
  }
  res.json({ success: true, intakeToken: token });
};


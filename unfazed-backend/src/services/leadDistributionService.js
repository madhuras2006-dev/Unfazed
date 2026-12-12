const Therapist = require('../models/Therapist');
const Lead = require('../models/Lead');
const { canAccess } = require('./entitlementService');
const { escapeRegex } = require('../utils/time');

const WINDOW_DAYS = 30;

/** Finds therapists whose profile matches, from the strictest match to the loosest allowed one. */
async function candidatesFor(lead) {
  const byConcern = lead.concern ? { specializations: new RegExp(`^${escapeRegex(lead.concern)}$`, 'i') } : null;
  const byLanguage = lead.language ? { languages: new RegExp(`^${escapeRegex(lead.language)}$`, 'i') } : null;
  // A named concern must always match. Language is only a preference: it narrows the pick when possible.
  // Without a concern, language alone is used, and with neither, anyone eligible qualifies.
  const attempts = [];
  if (byConcern && byLanguage) attempts.push({ ...byConcern, ...byLanguage });
  if (byConcern) attempts.push(byConcern);
  if (!byConcern && byLanguage) attempts.push(byLanguage);
  if (!byConcern) attempts.push({});

  for (const filter of attempts) {
    const found = await Therapist.find(filter).select('_id name slug');
    const eligible = [];
    for (const t of found) {
      // Both questions are answered by the entitlement service: does the plan include enquiries, and is there room for a new client?
      const [receives, room] = await Promise.all([canAccess(t._id, 'leadDistribution'), canAccess(t._id, 'activeClients')]);
      if (receives.allowed && room.allowed) eligible.push(t);
    }
    if (eligible.length) return eligible;
  }
  return [];
}

/**
 * Picks ONE therapist for a platform enquiry: the eligible match with the fewest enquiries in the last
 * 30 days (so work is shared fairly). Returns the updated lead; status "unassigned" when nobody fits.
 */
async function distributeLead(lead) {
  const candidates = await candidatesFor(lead);
  if (!candidates.length) {
    lead.status = 'unassigned';
    await lead.save();
    return lead;
  }
  const since = new Date(Date.now() - WINDOW_DAYS * 86400000);
  const counts = await Lead.aggregate([
    { $match: { therapist: { $in: candidates.map((c) => c._id) }, assignedAt: { $gte: since } } },
    { $group: { _id: '$therapist', n: { $sum: 1 } } },
  ]);
  const load = (t) => counts.find((c) => String(c._id) === String(t._id))?.n || 0;
  const chosen = [...candidates].sort((a, b) => load(a) - load(b) || String(a._id).localeCompare(String(b._id)))[0];
  lead.therapist = chosen._id;
  lead.status = 'new';
  lead.assignedAt = new Date();
  await lead.save();
  return lead;
}

module.exports = { distributeLead, candidatesFor };

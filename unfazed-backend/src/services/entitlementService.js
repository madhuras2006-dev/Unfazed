/**
 * THE single source of truth for "is this therapist allowed to do/use this?".
 *
 *   canAccess(therapistId, featureKey, { requested })  ->  decision object
 *
 * Every gated backend route goes through this file (directly or via entitlementMiddleware).
 * Nothing outside this file compares subscription tier names. What a plan contains lives in the
 * SubscriptionTierConfig collection; what a feature key means lives in config/features.js.
 */
const features = require('../config/features');
const Therapist = require('../models/Therapist');
const SubscriptionTierConfig = require('../models/SubscriptionTierConfig');
const { getTierConfig } = require('./tierConfigService');
const { ApiError } = require('../middleware/errorHandler');

function definition(featureKey) {
  const def = features[featureKey];
  if (!def) throw new Error(`Unknown feature key "${featureKey}". Add it to config/features.js`);
  return def;
}

/** Evaluates one feature against one tier document (no database calls except usage). */
function evaluate(def, tier, used, requested) {
  if (def.type === 'flag') return { allowed: Boolean(tier.features?.[def.flagKey]), limit: null };
  const raw = tier.limits?.[def.limitKey];
  const limit = raw === undefined ? 0 : raw; // a missing limit means "none", never "unlimited"
  if (limit === null) return { allowed: true, limit: null };
  const need = requested ?? 1;
  return { allowed: def.usage ? used + need <= limit : need <= limit, limit };
}

/** The cheapest plan above the current one that would allow this, or null. Computed from data, not names. */
async function findUpgrade(currentTier, featureKey, requested) {
  const def = definition(featureKey);
  const tiers = await SubscriptionTierConfig.find({ active: true, sortOrder: { $gt: currentTier.sortOrder } }).sort({ sortOrder: 1 });
  for (const t of tiers) {
    // usage is not re-counted: a higher plan is judged on its limit for the requested amount
    const raw = t.limits?.[def.limitKey];
    const ok = def.type === 'flag'
      ? Boolean(t.features?.[def.flagKey])
      : raw === null || (raw !== undefined && (requested ?? 1) <= raw);
    if (ok) return { tierKey: t.key, displayName: t.displayName, monthlyPricePaise: t.monthlyPricePaise, limit: def.type === 'limit' ? raw ?? null : undefined };
  }
  return null;
}

async function loadTherapist(therapistOrId) {
  if (therapistOrId && therapistOrId._id && therapistOrId.subscriptionTier !== undefined) return therapistOrId;
  const id = therapistOrId?._id || therapistOrId;
  const t = await Therapist.findById(id);
  if (!t) throw new ApiError(404, 'Therapist not found');
  return t;
}

async function canAccess(therapistId, featureKey, { requested } = {}) {
  const def = definition(featureKey);
  const therapist = await loadTherapist(therapistId);
  const tier = await getTierConfig(therapist);
  const used = def.usage ? await def.usage(therapist._id) : null;
  const { allowed, limit } = evaluate(def, tier, used, requested);

  const decision = {
    allowed,
    featureKey,
    type: def.type,
    tier: { key: tier.key, displayName: tier.displayName },
    limit,
    used,
    message: allowed ? null : def.message,
    upgrade: null,
  };
  if (!allowed) decision.upgrade = await findUpgrade(tier, featureKey, requested);
  return decision;
}

/** Throws a 403 carrying everything the upgrade prompt needs. */
async function assertAccess(therapistId, featureKey, opts) {
  const decision = await canAccess(therapistId, featureKey, opts);
  if (!decision.allowed) {
    throw new ApiError(403, decision.message, undefined, {
      code: 'ENTITLEMENT_REQUIRED',
      upgrade: { feature: featureKey, message: decision.message, limit: decision.limit, used: decision.used, currentPlan: decision.tier.displayName, requiredPlan: decision.upgrade },
    });
  }
  return decision;
}

/** Everything the dashboard needs in one call (the frontend never sees tier names as logic). */
async function getEntitlements(therapistId) {
  const therapist = await loadTherapist(therapistId);
  const tier = await getTierConfig(therapist);
  const out = {};
  for (const key of Object.keys(features)) {
    const d = await canAccess(therapist, key);
    out[key] = { allowed: d.allowed, limit: d.limit, used: d.used, upgrade: d.upgrade, message: d.message };
  }
  return {
    plan: { key: tier.key, displayName: tier.displayName, monthlyPricePaise: tier.monthlyPricePaise, renewsAt: therapist.subscriptionRenewsAt || null },
    features: out,
  };
}

/** Numeric cap for a limit feature (null = unlimited). Used to clamp things like analytics history. */
async function getLimit(therapistId, featureKey) {
  const d = await canAccess(therapistId, featureKey, { requested: 0 });
  return d.limit;
}

module.exports = { canAccess, assertAccess, getEntitlements, getLimit };

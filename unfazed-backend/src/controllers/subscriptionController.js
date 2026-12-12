const SubscriptionTierConfig = require('../models/SubscriptionTierConfig');
const Payment = require('../models/Payment');
const { ApiError } = require('../middleware/errorHandler');
const { getTierConfig } = require('../services/tierConfigService');
const { getEntitlements } = require('../services/entitlementService');
const paymentService = require('../services/paymentService');

const publicTier = (t) => ({ key: t.key, displayName: t.displayName, description: t.description, sortOrder: t.sortOrder, monthlyPricePaise: t.monthlyPricePaise, platformFeeBps: t.platformFeeBps, limits: t.limits, features: t.features });

/** PUBLIC: plans and prices, read from the database (powers the landing page pricing and the plans page). */
exports.listTiers = async (req, res) => {
  const tiers = await SubscriptionTierConfig.find({ active: true }).sort({ sortOrder: 1 });
  res.json({ success: true, tiers: tiers.map(publicTier) });
};

exports.getEntitlements = async (req, res) => {
  res.json({ success: true, ...(await getEntitlements(req.therapist)) });
};

exports.getSubscription = async (req, res) => {
  const [entitlements, tiers, current] = await Promise.all([
    getEntitlements(req.therapist),
    SubscriptionTierConfig.find({ active: true }).sort({ sortOrder: 1 }),
    getTierConfig(req.therapist),
  ]);
  const history = await Payment.find({ therapist: req.therapist._id, purpose: 'subscription', status: 'paid' }).sort({ paidAt: -1 }).limit(12);
  res.json({
    success: true, ...entitlements,
    currentKey: current.key,
    tiers: tiers.map(publicTier),
    payments: history.map((p) => ({ id: p._id, description: p.description, amountPaise: p.amountPaise, paidAt: p.paidAt })),
  });
};

/**
 * Change plan. A plan that costs no more than the current one is applied at once (no charge).
 * A more expensive plan is paid for through the same gateway as everything else, and the plan changes
 * only when the payment is confirmed.
 */
exports.changePlan = async (req, res) => {
  const target = await SubscriptionTierConfig.findOne({ key: String(req.body.tierKey).toLowerCase(), active: true });
  if (!target) throw new ApiError(404, 'That plan does not exist');
  const current = await getTierConfig(req.therapist);
  if (String(target._id) === String(current._id)) throw new ApiError(409, 'You are already on this plan');

  if (target.monthlyPricePaise <= current.monthlyPricePaise) {
    req.therapist.subscriptionTier = target.key;
    req.therapist.subscriptionRenewsAt = target.monthlyPricePaise > 0 ? new Date(Date.now() + 30 * 86400000) : undefined;
    await req.therapist.save();
    return res.json({ success: true, changed: true, plan: { key: target.key, displayName: target.displayName } });
  }

  const order = await paymentService.createOrder({
    therapist: req.therapist, client: null, purpose: 'subscription', tierKey: target.key,
    amountPaise: target.monthlyPricePaise, description: `${target.displayName} plan, 1 month`,
  });
  return res.status(201).json({ success: true, changed: false, checkout: order.checkout });
};

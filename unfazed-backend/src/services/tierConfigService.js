const SubscriptionTierConfig = require('../models/SubscriptionTierConfig');
const defaultTiers = require('../config/defaultTiers');
const { ApiError } = require('../middleware/errorHandler');

/** Inserts the starting tiers only when the collection is empty. Safe to call on every start. */
async function ensureDefaultTiers() {
  if ((await SubscriptionTierConfig.estimatedDocumentCount()) === 0) {
    await SubscriptionTierConfig.insertMany(defaultTiers);
  }
}

/**
 * Looks up the tier document for a therapist. This is a DATA lookup (what does this plan contain?).
 * Deciding whether a feature is allowed is the entitlement service's job (Module 7).
 */
async function getTierConfig(therapist) {
  const key = therapist.subscriptionTier || 'free';
  const config = (await SubscriptionTierConfig.findOne({ key })) || (await SubscriptionTierConfig.findOne({ isDefault: true }));
  if (!config) throw new ApiError(500, 'Subscription configuration is missing. Run the seed or start the server once.');
  return config;
}

module.exports = { ensureDefaultTiers, getTierConfig };

const mongoose = require('mongoose');

/**
 * One document per subscription tier. Prices, fees, caps and feature flags all live here,
 * so changing a plan never needs a code change. (Module 7 reads limits/features through the
 * entitlement service; Module 4 reads platformFeeBps.)
 */
const tierSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, required: true },
    description: { type: String, default: '' },
    sortOrder: { type: Number, default: 0 },
    isDefault: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    monthlyPricePaise: { type: Number, required: true, min: 0 },
    platformFeeBps: { type: Number, required: true, min: 0, max: 10000 }, // 500 = 5%
    limits: { type: mongoose.Schema.Types.Mixed, default: {} }, // e.g. { maxActiveClients: 5 }, null = unlimited
    features: { type: mongoose.Schema.Types.Mixed, default: {} }, // e.g. { noteTemplates: true }
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model('SubscriptionTierConfig', tierSchema);

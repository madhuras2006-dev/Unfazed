const mongoose = require('mongoose');

const serviceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300, default: '' },
    durationMinutes: { type: Number, required: true, enum: [30, 45, 60, 90] },
    // Money is always stored in paise (1 INR = 100 paise) to avoid floating point errors.
    pricePaise: { type: Number, required: true, min: 0 },
  },
  { _id: true }
);

const therapistSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    title: { type: String, trim: true, maxlength: 100, default: '' }, // e.g. "Clinical Psychologist"
    tagline: { type: String, trim: true, maxlength: 160, default: '' },
    bio: { type: String, trim: true, maxlength: 3000, default: '' },
    city: { type: String, trim: true, maxlength: 80, default: '' },
    photoUrl: { type: String, trim: true, default: '' },
    specializations: { type: [String], default: [] },
    languages: { type: [String], default: [] },
    services: { type: [serviceSchema], default: [] },
    timezone: { type: String, default: 'Asia/Kolkata' },
    // Billing preferences. Prices include tax. GST lines appear on invoices only when a GSTIN is set.
    billing: {
      legalName: { type: String, trim: true, maxlength: 120, default: '' },
      gstin: { type: String, trim: true, uppercase: true, maxlength: 15, default: '' },
      address: { type: String, trim: true, maxlength: 300, default: '' },
      gstRateBps: { type: Number, default: 0, min: 0, max: 2800 }, // 1800 = 18%
      advanceBps: { type: Number, default: 10000, min: 0, max: 10000 }, // share of the fee collected when booking
    },
    // Name of the tier in SubscriptionTierConfig. Resolved ONLY by the entitlement service (Module 7).
    subscriptionTier: { type: String, default: 'free' },
    subscriptionRenewsAt: Date,
  },
  { timestamps: true }
);

/** What the PUBLIC (branded page) is allowed to see. Whitelist, never blacklist. */
therapistSchema.methods.toPublic = function toPublic() {
  return {
    name: this.name,
    slug: this.slug,
    title: this.title,
    tagline: this.tagline,
    bio: this.bio,
    city: this.city,
    photoUrl: this.photoUrl,
    specializations: this.specializations,
    languages: this.languages,
    timezone: this.timezone,
    advanceBps: this.billing?.advanceBps ?? 10000, // so the booking page can show what is due now
    services: this.services.map((s) => ({
      id: s._id,
      name: s.name,
      description: s.description,
      durationMinutes: s.durationMinutes,
      pricePaise: s.pricePaise,
    })),
  };
};

/** What the logged-in therapist sees about themselves. Never includes the password hash. */
therapistSchema.methods.toPrivate = function toPrivate() {
  return { id: this._id, email: this.email, ...this.toPublic() };
};

module.exports = mongoose.model('Therapist', therapistSchema);

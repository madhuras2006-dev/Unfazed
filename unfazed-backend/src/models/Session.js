const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    // Snapshot of the service at booking time, so later edits do not rewrite history.
    service: {
      serviceId: mongoose.Schema.Types.ObjectId,
      name: { type: String, required: true },
      durationMinutes: { type: Number, required: true },
      pricePaise: { type: Number, required: true },
    },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    bufferMinutes: { type: Number, default: 0 },
    clientTimezone: { type: String, default: 'Asia/Kolkata' },
    status: { type: String, enum: ['pending_payment', 'confirmed', 'completed', 'cancelled', 'no_show'], default: 'confirmed' },
    paymentStatus: { type: String, enum: ['not_required', 'pending', 'paid', 'refunded', 'expired'], default: 'not_required' },
    holdExpiresAt: Date, // an unpaid booking keeps its slot only until this moment
    sendPortalLink: { type: Boolean, default: false }, // booked without a private link: email one when confirmed
    package: { type: mongoose.Schema.Types.ObjectId, ref: 'ClientPackage' }, // set when a package credit paid for it
    cancelledAt: Date,
    // ---- double-booking guard ----
    // Time is cut into 5-minute blocks; every block a session occupies (including its buffer)
    // gets a key "<therapistId>:<blockNumber>". A UNIQUE index on these keys means MongoDB itself
    // refuses overlapping sessions, even when two requests arrive at the same instant.
    lockKeys: { type: [String], default: [] },
    isActive: { type: Boolean, default: true }, // false once cancelled, which frees the keys
  },
  { timestamps: true }
);

sessionSchema.index({ lockKeys: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
sessionSchema.index({ therapist: 1, startAt: 1 });
sessionSchema.index({ client: 1, startAt: -1 });

const BLOCK_MS = 5 * 60 * 1000;

/** Keys for every 5-minute block from start to end+buffer. */
sessionSchema.statics.buildLockKeys = function buildLockKeys(therapistId, startAt, endAt, bufferMinutes) {
  const first = Math.floor(startAt.getTime() / BLOCK_MS);
  const last = Math.ceil((endAt.getTime() + bufferMinutes * 60000) / BLOCK_MS);
  const keys = [];
  for (let b = first; b < last; b += 1) keys.push(`${therapistId}:${b}`);
  return keys;
};

module.exports = mongoose.model('Session', sessionSchema);

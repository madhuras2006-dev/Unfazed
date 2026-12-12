const mongoose = require('mongoose');

// A package a CLIENT bought. Snapshots the terms at purchase time.
const clientPackageSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true, index: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    package: { type: mongoose.Schema.Types.ObjectId, ref: 'Package', required: true },
    name: { type: String, required: true },
    sessionsTotal: { type: Number, required: true },
    sessionsUsed: { type: Number, default: 0, min: 0 },
    perSessionPricePaise: { type: Number, required: true },
    totalPaise: { type: Number, required: true },
    validityDays: { type: Number, required: true },
    status: { type: String, enum: ['pending_payment', 'active', 'cancelled'], default: 'pending_payment' },
    activatedAt: Date,
    expiresAt: Date, // set when payment succeeds: activatedAt + validityDays
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
  },
  { timestamps: true }
);

/** Human-friendly state, including expiry tracking. */
clientPackageSchema.methods.effectiveStatus = function effectiveStatus(now = new Date()) {
  if (this.status !== 'active') return this.status;
  if (this.expiresAt && this.expiresAt <= now) return 'expired';
  if (this.sessionsUsed >= this.sessionsTotal) return 'exhausted';
  return 'active';
};

clientPackageSchema.methods.toSafe = function toSafe() {
  return {
    id: this._id,
    name: this.name,
    status: this.effectiveStatus(),
    sessionsTotal: this.sessionsTotal,
    sessionsUsed: this.sessionsUsed,
    sessionsRemaining: Math.max(0, this.sessionsTotal - this.sessionsUsed),
    perSessionPricePaise: this.perSessionPricePaise,
    totalPaise: this.totalPaise,
    activatedAt: this.activatedAt,
    expiresAt: this.expiresAt,
  };
};

module.exports = mongoose.model('ClientPackage', clientPackageSchema);

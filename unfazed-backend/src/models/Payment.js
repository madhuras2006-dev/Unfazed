const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true, index: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', index: true, required() { return this.purpose !== 'subscription'; } },
    purpose: { type: String, enum: ['session', 'package', 'subscription'], required: true },
    tierKey: String, // for purpose "subscription": the plan being bought
    session: { type: mongoose.Schema.Types.ObjectId, ref: 'Session' },
    clientPackage: { type: mongoose.Schema.Types.ObjectId, ref: 'ClientPackage' },
    description: { type: String, required: true },

    // Money, all in paise. platformFeeBps is a snapshot of the tier config at order time.
    amountPaise: { type: Number, required: true, min: 1 },
    platformFeeBps: { type: Number, required: true },
    platformFeePaise: { type: Number, required: true },
    netAmountPaise: { type: Number, required: true },
    currency: { type: String, default: 'INR' },

    gateway: { type: String, enum: ['razorpay', 'demo'], required: true },
    gatewayOrderId: { type: String, required: true, unique: true },
    gatewayTransactionId: { type: String }, // Razorpay payment id (pay_...)
    status: { type: String, enum: ['created', 'paid', 'failed', 'refunded', 'expired'], default: 'created', index: true },
    paidAt: Date,
    refundedAt: Date,
    refundId: String,
    attempts: { type: Number, default: 0 },
    lastError: String,

    // Flags a human needs to look at (e.g. paid after the slot was lost).
    requiresAttention: { type: Boolean, default: false },
    attentionReason: String,

    // Invoice facts frozen at the moment of payment.
    invoiceNumber: String,
    invoice: {
      legalName: String, gstin: String, address: String,
      gstRateBps: Number, taxableValuePaise: Number, gstPaise: Number,
      clientName: String, clientEmail: String,
    },
    // The payer proves ownership of the receipt with this secret (only the hash is stored).
    receiptTokenHash: { type: String, select: false },
  },
  { timestamps: true }
);

// A gateway transaction id can only ever belong to one payment (prevents duplicate processing).
paymentSchema.index({ gatewayTransactionId: 1 }, { unique: true, partialFilterExpression: { gatewayTransactionId: { $type: 'string' } } });
paymentSchema.index({ invoiceNumber: 1, therapist: 1 }, { unique: true, partialFilterExpression: { invoiceNumber: { $type: 'string' } } });

paymentSchema.methods.toTherapistView = function toTherapistView() {
  const o = this.toObject();
  delete o.receiptTokenHash; delete o.__v;
  return { ...o, id: o._id };
};

module.exports = mongoose.model('Payment', paymentSchema);

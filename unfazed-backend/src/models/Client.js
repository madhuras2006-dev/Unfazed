const mongoose = require('mongoose');

const intakeSchema = new mongoose.Schema(
  {
    submittedAt: Date,
    demographics: {
      dateOfBirth: Date,
      gender: { type: String, maxlength: 40 },
      occupation: { type: String, maxlength: 100 },
      city: { type: String, maxlength: 80 },
      emergencyContactName: { type: String, maxlength: 100 },
      emergencyContactPhone: { type: String, maxlength: 30 },
    },
    presentingConcern: { type: String, maxlength: 3000 },
    history: {
      previousTherapy: Boolean,
      previousTherapyDetails: { type: String, maxlength: 1000 },
      medications: { type: String, maxlength: 1000 },
      medicalHistory: { type: String, maxlength: 1500 },
      familyHistory: { type: String, maxlength: 1500 },
    },
  },
  { _id: false }
);

const clientSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    tags: { type: [String], default: [] },
    intake: { type: intakeSchema, default: undefined },
    // Secret link for the client portal. Only the hash is stored.
    // Up to 5 active links per client (hashes only). Querying { portalTokenHash: hash } matches inside the array.
    portalTokenHash: { type: [String], select: false, index: true },
  },
  { timestamps: true }
);

// A person can be a client of several therapists, but only once per therapist.
clientSchema.index({ therapist: 1, email: 1 }, { unique: true });

clientSchema.methods.toSafe = function toSafe() {
  const o = this.toObject();
  delete o.portalTokenHash;
  delete o.__v;
  return { ...o, id: o._id, intakeCompleted: Boolean(o.intake && o.intake.submittedAt) };
};

module.exports = mongoose.model('Client', clientSchema);

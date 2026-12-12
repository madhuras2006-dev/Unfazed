const mongoose = require('mongoose');

/**
 * Append-only audit record of a client's consent.
 * Records are never edited or deleted by the application: the model blocks update/delete calls.
 * The exact consent text is stored with each record, so we can always prove what was agreed to.
 */
const consentSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true, index: true, immutable: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true, index: true, immutable: true },
    type: { type: String, required: true, immutable: true },
    version: { type: String, required: true, immutable: true },
    text: { type: String, required: true, immutable: true },
    accepted: { type: Boolean, required: true, immutable: true },
    acceptedAt: { type: Date, required: true, immutable: true }, // set by the server, never by the browser
    ipAddress: { type: String, immutable: true },
    userAgent: { type: String, immutable: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const blocked = ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete'];
blocked.forEach((op) => {
  consentSchema.pre(op, function preventChange() {
    throw new Error('Consent records are append-only and cannot be changed or deleted');
  });
});

module.exports = mongoose.model('Consent', consentSchema);

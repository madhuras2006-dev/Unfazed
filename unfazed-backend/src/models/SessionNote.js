const mongoose = require('mongoose');

const noteSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true, index: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    session: { type: mongoose.Schema.Types.ObjectId, ref: 'Session' },
    // "private" = therapist only, always. "shared" = the client may read it in their portal.
    type: { type: String, enum: ['private', 'shared'], required: true, default: 'private' },
    format: { type: String, enum: ['freeform', 'soap', 'dap'], default: 'freeform' },
    title: { type: String, trim: true, maxlength: 150, default: '' },
    contentHtml: { type: String, default: '', maxlength: 100000 },
  },
  { timestamps: true }
);

noteSchema.index({ therapist: 1, client: 1, type: 1, createdAt: -1 });

module.exports = mongoose.model('SessionNote', noteSchema);

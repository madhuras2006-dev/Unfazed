const mongoose = require('mongoose');

// A person asking for help: either through one therapist's page, or through the Unfazed "find a therapist" form.
const leadSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', index: true }, // empty until assigned
    source: { type: String, enum: ['profile', 'platform'], required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    message: { type: String, trim: true, maxlength: 1000, default: '' },
    language: { type: String, trim: true, maxlength: 40, default: '' },
    concern: { type: String, trim: true, maxlength: 60, default: '' }, // e.g. "Anxiety"
    status: { type: String, enum: ['new', 'contacted', 'converted', 'closed', 'unassigned'], default: 'new' },
    assignedAt: Date,
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client' }, // set when converted
  },
  { timestamps: true }
);

module.exports = mongoose.model('Lead', leadSchema);

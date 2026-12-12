const mongoose = require('mongoose');

const waitlistSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    serviceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    serviceName: { type: String },
    durationMinutes: { type: Number, required: true },
    note: { type: String, maxlength: 300, default: '' },
    status: { type: String, enum: ['waiting', 'notified', 'removed'], default: 'waiting' },
    notifiedAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Waitlist', waitlistSchema);

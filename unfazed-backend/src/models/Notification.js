const mongoose = require('mongoose');

/**
 * A log/queue of every message the platform sends (or will send). Scheduled reminders live here
 * with status "scheduled" until the worker sends them. Bodies are stored WITHOUT private links.
 */
const notificationSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', index: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client' },
    session: { type: mongoose.Schema.Types.ObjectId, ref: 'Session', index: true },
    event: { type: String, required: true },
    channel: { type: String, enum: ['email', 'whatsapp'], required: true },
    recipientRole: { type: String, enum: ['client', 'therapist', 'lead', 'waitlist'], required: true },
    to: { type: String, default: '' },
    subject: { type: String, default: '' },
    body: { type: String, default: '' },
    status: { type: String, enum: ['scheduled', 'processing', 'queued', 'sent', 'logged', 'failed', 'cancelled', 'skipped'], default: 'processing', index: true },
    sendAt: Date,
    sentAt: Date,
    error: String,
    providerId: String,
    dedupeKey: String,
  },
  { timestamps: true }
);

notificationSchema.index({ status: 1, sendAt: 1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });

module.exports = mongoose.model('Notification', notificationSchema);

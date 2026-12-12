const mongoose = require('mongoose');

// Remembers webhook event ids we have already handled, so a retried webhook is never processed twice.
const schema = new mongoose.Schema(
  { eventId: { type: String, required: true, unique: true }, type: String, createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 } },
  { versionKey: false }
);
module.exports = mongoose.model('WebhookEvent', schema);

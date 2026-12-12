const mongoose = require('mongoose');

// One chat message between a therapist and one of their clients.
const messageSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    sender: { type: String, enum: ['therapist', 'client'], required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 }, // plain text only, never rendered as HTML
    readAt: Date, // when the OTHER side read it (read receipt)
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

messageSchema.index({ therapist: 1, client: 1, createdAt: 1 });
messageSchema.index({ therapist: 1, client: 1, sender: 1, readAt: 1 });

module.exports = mongoose.model('Message', messageSchema);

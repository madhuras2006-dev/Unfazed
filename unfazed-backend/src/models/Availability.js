const mongoose = require('mongoose');

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const weeklySchema = new mongoose.Schema(
  {
    dayOfWeek: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday
    startTime: { type: String, match: timeRegex, required: true }, // "HH:mm" in the therapist's timezone
    endTime: { type: String, match: timeRegex, required: true },
  },
  { _id: false }
);

// One-time exceptions for a single calendar date.
//  type "open"    -> extra availability in startTime-endTime (both required)
//  type "blocked" -> not available; with no times the whole day is blocked
const overrideSchema = new mongoose.Schema(
  {
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
    type: { type: String, enum: ['open', 'blocked'], required: true },
    startTime: { type: String, match: timeRegex },
    endTime: { type: String, match: timeRegex },
    note: { type: String, maxlength: 120 },
  },
  { _id: true }
);

const availabilitySchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true, unique: true },
    timezone: { type: String, default: 'Asia/Kolkata' },
    weeklyTemplate: { type: [weeklySchema], default: [] },
    overrides: { type: [overrideSchema], default: [] },
    // Scheduling rules. Defaults live here (and are editable per therapist), not in route code.
    bufferMinutes: { type: Number, default: 10, min: 0, max: 60 },
    slotStepMinutes: { type: Number, default: 30, enum: [15, 30, 60] },
    minNoticeHours: { type: Number, default: 4, min: 0, max: 168 },
    maxAdvanceDays: { type: Number, default: 60, min: 1, max: 180 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Availability', availabilitySchema);

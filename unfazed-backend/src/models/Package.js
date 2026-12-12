const mongoose = require('mongoose');
const { packageSizes } = require('../config/platform');

// A package a therapist SELLS (a template): "6 sessions at Rs X each, valid 90 days".
const packageSchema = new mongoose.Schema(
  {
    therapist: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapist', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300, default: '' },
    sessionCount: { type: Number, required: true, enum: packageSizes },
    perSessionPricePaise: { type: Number, required: true, min: 100 },
    validityDays: { type: Number, required: true, min: 7, max: 730 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

packageSchema.virtual('totalPricePaise').get(function total() { return this.sessionCount * this.perSessionPricePaise; });
packageSchema.set('toJSON', { virtuals: true });
packageSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Package', packageSchema);

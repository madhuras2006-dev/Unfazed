// Platform-wide settings that are NOT per-therapist money values. (Fees and prices live in the database.)
module.exports = {
  currency: 'INR',
  // How long an unpaid booking keeps its time slot before it is released.
  paymentHoldMinutes: Number(process.env.PAYMENT_HOLD_MINUTES) || 15,
  // Allowed package sizes from the project brief.
  packageSizes: [3, 6, 12],
  // How long one paid plan period lasts.
  subscriptionPeriodDays: 30,
};

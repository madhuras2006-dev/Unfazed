// Starting data for the SubscriptionTierConfig collection (inserted only if the collection is empty).
// After that, the DATABASE is the source of truth. Edit the documents, not this file.
// All money is in paise. null means "unlimited".
module.exports = [
  {
    key: 'free', displayName: 'Starter', description: 'Everything you need to start.', sortOrder: 1, isDefault: true,
    monthlyPricePaise: 0, platformFeeBps: 500,
    limits: { maxActiveClients: 5, analyticsHistoryMonths: 1 },
    features: { noteTemplates: false, advancedAnalytics: false, leadDistribution: false },
  },
  {
    key: 'pro', displayName: 'Professional', description: 'For a growing practice.', sortOrder: 2, isDefault: false,
    monthlyPricePaise: 99900, platformFeeBps: 200,
    limits: { maxActiveClients: 50, analyticsHistoryMonths: 6 },
    features: { noteTemplates: true, advancedAnalytics: false, leadDistribution: true },
  },
  {
    key: 'practice', displayName: 'Practice', description: 'No limits, full analytics.', sortOrder: 3, isDefault: false,
    monthlyPricePaise: 249900, platformFeeBps: 0,
    limits: { maxActiveClients: null, analyticsHistoryMonths: 24 },
    features: { noteTemplates: true, advancedAnalytics: true, leadDistribution: true },
  },
];

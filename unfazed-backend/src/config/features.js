/**
 * Registry of every gated capability. The entitlement service reads THIS to know what a feature key means,
 * and the tier configuration in the database to know what each plan allows. No route or component
 * ever looks at a tier name.
 *
 *  type "flag"  : the plan either has it or not        (tier.features[flagKey])
 *  type "limit" : the plan has a numeric cap or null   (tier.limits[limitKey], null = unlimited)
 *                 `usage` (optional) counts what is already used; without it, the caller passes the requested value.
 */
const Client = require('../models/Client');

module.exports = {
  activeClients: {
    type: 'limit', limitKey: 'maxActiveClients', unit: 'active clients',
    usage: (therapistId) => Client.countDocuments({ therapist: therapistId, status: 'active' }),
    message: 'You have reached the active client limit of your plan.',
  },
  noteTemplates: { type: 'flag', flagKey: 'noteTemplates', message: 'SOAP and DAP note templates are not included in your plan.' },
  advancedAnalytics: { type: 'flag', flagKey: 'advancedAnalytics', message: 'Advanced analytics are not included in your plan.' },
  analyticsHistory: { type: 'limit', limitKey: 'analyticsHistoryMonths', unit: 'months of history', message: 'Your plan includes a shorter analytics history.' },
  leadDistribution: { type: 'flag', flagKey: 'leadDistribution', message: 'Receiving new client enquiries from Unfazed is not included in your plan.' },
};

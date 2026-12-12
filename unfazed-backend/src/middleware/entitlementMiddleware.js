const { assertAccess } = require('../services/entitlementService');

/**
 * Route guard: requireFeature('noteTemplates')
 *   options.requested : number or (req) => number   (for limits, how much is being asked for)
 *   options.when      : (req) => boolean            (only check in some cases, e.g. when a template is chosen)
 * The decision itself is made ONLY by the entitlement service.
 */
function requireFeature(featureKey, options = {}) {
  return async function entitlementGuard(req, res, next) {
    if (options.when && !options.when(req)) return next();
    const requested = typeof options.requested === 'function' ? options.requested(req) : options.requested;
    await assertAccess(req.therapist._id, featureKey, { requested });
    return next();
  };
}

module.exports = { requireFeature };

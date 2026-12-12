const Client = require('../models/Client');
const { ApiError } = require('../middleware/errorHandler');
const { generateToken, hashToken } = require('../utils/tokens');
const { canAccess } = require('./entitlementService');
const { notify } = require('./notificationService');

/**
 * Works out WHO is booking or buying.
 *  - With a portalToken (the client's private link): that exact client, nobody else.
 *  - With only name/email: find the therapist's client with that email, or create one.
 *    A brand-new client receives a private portal token. An EXISTING client does not get one back,
 *    otherwise anyone who knows an email address could take over that client's portal.
 */
async function resolveClient({ therapist, portalToken, clientInput }) {
  if (portalToken) {
    const client = await Client.findOne({ portalTokenHash: hashToken(portalToken), therapist: therapist._id });
    if (!client) throw new ApiError(404, 'This private link is not valid. Please ask your therapist for a new one');
    return { client, newPortalToken: null, viaToken: true };
  }
  if (!clientInput) throw new ApiError(400, 'Please enter your details');

  const email = clientInput.email.toLowerCase();
  let client = await Client.findOne({ therapist: therapist._id, email });
  let newPortalToken = null;
  if (!client) {
    // Plan limit: refuse a NEW client when the therapist's active-client cap is reached (checked by the entitlement service).
    const room = await canAccess(therapist, 'activeClients');
    if (!room.allowed) {
      notify('entitlement.limit_reached', { therapistId: String(therapist._id) });
      throw new ApiError(409, 'This therapist is not taking new clients at the moment. Please check back later or contact them directly');
    }
    newPortalToken = generateToken();
    client = await Client.create({
      therapist: therapist._id,
      name: clientInput.name,
      email,
      phone: clientInput.phone || '',
      timezone: clientInput.timezone,
      portalTokenHash: hashToken(newPortalToken),
    });
  }
  return { client, newPortalToken, viaToken: false };
}

/**
 * Creates one more private link for a client WITHOUT cancelling the ones they already have
 * (keeps the 5 newest). Returns the full link. It is emailed, never stored in readable form.
 */
async function issuePortalLink(client, therapist) {
  const token = generateToken();
  await Client.updateOne({ _id: client._id }, { $push: { portalTokenHash: { $each: [hashToken(token)], $slice: -5 } } });
  const base = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0];
  return `${base}/${therapist.slug}/portal/${token}`;
}

module.exports = { resolveClient, issuePortalLink };

const crypto = require('crypto');

/** Random secret for client portal links. Only the SHA-256 hash is stored in the database. */
function generateToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

module.exports = { generateToken, hashToken };

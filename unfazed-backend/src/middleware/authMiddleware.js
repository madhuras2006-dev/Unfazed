const jwt = require('jsonwebtoken');
const Therapist = require('../models/Therapist');
const { ApiError } = require('./errorHandler');

/** Verifies the "Authorization: Bearer <token>" header and loads req.therapist. */
async function protect(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Please log in to continue');

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (e) {
    throw new ApiError(401, 'Your session has expired. Please log in again');
  }

  const therapist = await Therapist.findById(payload.id);
  if (!therapist) throw new ApiError(401, 'Account no longer exists');
  req.therapist = therapist;
  next();
}

function signToken(therapistId) {
  return jwt.sign({ id: therapistId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

module.exports = { protect, signToken };

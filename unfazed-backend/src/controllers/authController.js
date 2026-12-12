const bcrypt = require('bcryptjs');
const Therapist = require('../models/Therapist');
const { signToken } = require('../middleware/authMiddleware');
const { ApiError } = require('../middleware/errorHandler');
const { generateUniqueSlug } = require('../utils/generateSlug');

const slugExists = async (slug) => !!(await Therapist.exists({ slug }));

exports.register = async (req, res) => {
  const { name, email, password } = req.body;

  if (await Therapist.exists({ email: email.toLowerCase() })) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  // Retry a few times in the rare case two people register the same name at the same instant.
  let therapist;
  for (let attempt = 0; attempt < 3 && !therapist; attempt += 1) {
    const slug = await generateUniqueSlug(name, slugExists);
    try {
      therapist = await Therapist.create({ name, email, passwordHash, slug });
    } catch (err) {
      const slugClash = err.code === 11000 && err.keyPattern && err.keyPattern.slug;
      if (!slugClash || attempt === 2) throw err;
    }
  }

  res.status(201).json({
    success: true,
    token: signToken(therapist._id),
    therapist: therapist.toPrivate(),
  });
};

exports.login = async (req, res) => {
  const { email, password } = req.body;
  const therapist = await Therapist.findOne({ email: email.toLowerCase() }).select('+passwordHash');

  // Same message for "no such user" and "wrong password" so attackers cannot probe for accounts.
  const ok = therapist && (await bcrypt.compare(password, therapist.passwordHash));
  if (!ok) throw new ApiError(401, 'Incorrect email or password');

  res.json({
    success: true,
    token: signToken(therapist._id),
    therapist: therapist.toPrivate(),
  });
};

exports.me = async (req, res) => {
  res.json({ success: true, therapist: req.therapist.toPrivate() });
};

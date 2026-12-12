const Therapist = require('../models/Therapist');
const { ApiError } = require('../middleware/errorHandler');
const { isValidSlug, isReserved } = require('../utils/generateSlug');

/** PUBLIC: branded profile page data. Uses the whitelist serializer. */
exports.getPublicProfile = async (req, res) => {
  const therapist = await Therapist.findOne({ slug: req.params.slug.toLowerCase() });
  if (!therapist) throw new ApiError(404, 'This therapist page does not exist');
  res.json({ success: true, therapist: therapist.toPublic() });
};

/** PUBLIC: tells the editor whether a slug can be used. */
exports.checkSlug = async (req, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  if (!isValidSlug(slug)) {
    return res.json({ success: true, available: false, reason: 'Use 3-50 letters, numbers or single hyphens' });
  }
  if (isReserved(slug)) {
    return res.json({ success: true, available: false, reason: 'This name is reserved' });
  }
  const taken = await Therapist.exists({ slug });
  const mine = Boolean(req.therapist && req.therapist.slug === slug);
  res.json({ success: true, available: !taken || mine, reason: taken && !mine ? 'Already taken' : undefined });
};

/** PRIVATE: edit own profile. Only whitelisted fields can be changed. */
exports.updateMe = async (req, res) => {
  const t = req.therapist;
  const editable = ['name', 'title', 'tagline', 'bio', 'city', 'photoUrl', 'specializations', 'languages', 'services', 'timezone'];
  editable.forEach((key) => {
    if (req.body[key] !== undefined) t[key] = req.body[key];
  });

  if (req.body.slug !== undefined && req.body.slug.toLowerCase() !== t.slug) {
    const slug = req.body.slug.toLowerCase();
    if (!isValidSlug(slug)) throw new ApiError(400, 'Link must be 3-50 letters, numbers or single hyphens');
    if (isReserved(slug)) throw new ApiError(400, 'That link name is reserved. Please pick another');
    if (await Therapist.exists({ slug, _id: { $ne: t._id } })) throw new ApiError(409, 'That link is already taken');
    t.slug = slug;
  }

  await t.save();
  res.json({ success: true, therapist: t.toPrivate() });
};

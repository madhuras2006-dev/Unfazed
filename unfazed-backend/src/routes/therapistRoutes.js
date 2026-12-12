const router = require('express').Router();
const { body } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const { getPublicProfile, checkSlug, updateMe } = require('../controllers/therapistController');

const stringList = (field) =>
  body(field)
    .optional()
    .isArray({ max: 15 })
    .withMessage(`${field} must be a list of up to 15 items`)
    .bail()
    .custom((arr) => arr.every((v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 60))
    .withMessage(`Each item in ${field} must be short text`);

router.put(
  '/me',
  protect,
  [
    body('name').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
    body('title').optional().trim().isLength({ max: 100 }),
    body('tagline').optional().trim().isLength({ max: 160 }).withMessage('Tagline can be up to 160 characters'),
    body('bio').optional().trim().isLength({ max: 3000 }).withMessage('About can be up to 3000 characters'),
    body('city').optional().trim().isLength({ max: 80 }),
    body('photoUrl').optional({ values: 'falsy' }).isURL({ require_protocol: true }).withMessage('Photo must be a full URL'),
    body('slug').optional().isString(),
    stringList('specializations'),
    stringList('languages'),
    body('services').optional().isArray({ max: 10 }).withMessage('You can add up to 10 services'),
    body('services.*.name').trim().isLength({ min: 2, max: 80 }).withMessage('Each service needs a name'),
    body('services.*.durationMinutes').isIn([30, 45, 60, 90]).withMessage('Duration must be 30, 45, 60 or 90 minutes'),
    body('services.*.pricePaise').isInt({ min: 0, max: 10000000 }).withMessage('Price must be a valid amount'),
    body('services.*.description').optional().trim().isLength({ max: 300 }),
  ],
  validate,
  updateMe
);

router.get('/slug-check/:slug', (req, res, next) => {
  // Optional auth: logged-in users may keep their own slug.
  if (!req.headers.authorization) return next();
  return protect(req, res, next);
}, checkSlug);

router.get('/slug/:slug', getPublicProfile);

module.exports = router;

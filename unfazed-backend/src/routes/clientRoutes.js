const router = require('express').Router();
const { body, param, query } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const { isValidTimezone } = require('../utils/time');
const c = require('../controllers/clientController');
const { requireFeature } = require('../middleware/entitlementMiddleware');

router.use(protect);

const tags = body('tags').optional().isArray({ max: 10 }).bail()
  .custom((a) => a.every((t) => typeof t === 'string' && t.trim() && t.length <= 30)).withMessage('Tags must be short text');

router.get(
  '/',
  [
    query('status').optional().isIn(['active', 'inactive']),
    query('sort').optional().isIn(['name', 'lastSession', 'nextSession', 'createdAt', 'sessions']),
    query('order').optional().isIn(['asc', 'desc']),
    query('search').optional().isString().isLength({ max: 100 }),
    query('tag').optional().isString().isLength({ max: 30 }),
  ],
  validate,
  c.listClients
);

router.post(
  '/',
  requireFeature('activeClients'),
  [
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Please enter the client name'),
    body('email').trim().isEmail().withMessage('Please enter a valid email').normalizeEmail(),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 30 }),
    body('timezone').optional().custom(isValidTimezone).withMessage('Choose a valid timezone'),
    tags,
  ],
  validate,
  c.createClient
);

router.get('/:id', [param('id').isMongoId()], validate, c.getClient);

router.patch(
  '/:id',
  [
    param('id').isMongoId(),
    body('name').optional().trim().isLength({ min: 2, max: 100 }),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 30 }),
    body('status').optional().isIn(['active', 'inactive']),
    body('timezone').optional().custom(isValidTimezone),
    tags,
  ],
  validate,
  c.updateClient
);

router.post('/:id/intake-link', [param('id').isMongoId()], validate, c.regenerateLink);

module.exports = router;

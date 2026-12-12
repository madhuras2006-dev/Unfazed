const router = require('express').Router();
const { body, param, query } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const c = require('../controllers/leadController');
const { rateLimit } = require('../middleware/rateLimit');
const publicLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 15 });

const person = [
  body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Please enter your name'),
  body('email').trim().isEmail().withMessage('Please enter a valid email').normalizeEmail(),
  body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 30 }),
  body('message').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }).withMessage('Message is too long'),
];

router.post('/public', publicLimit, [...person, body('concern').optional({ values: 'falsy' }).trim().isLength({ max: 60 }), body('language').optional({ values: 'falsy' }).trim().isLength({ max: 40 })], validate, c.createPlatformLead);
router.post('/public/:slug', publicLimit, person, validate, c.createProfileLead);

router.get('/', protect, [query('status').optional().isIn(['new', 'contacted', 'converted', 'closed'])], validate, c.listLeads);
router.patch('/:id', protect, [param('id').isMongoId(), body('status').isIn(['new', 'contacted', 'closed']).withMessage('Invalid status')], validate, c.updateLead);
router.post('/:id/convert', protect, [param('id').isMongoId()], validate, c.convertLead);

module.exports = router;

const router = require('express').Router();
const { body } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const { register, login, me } = require('../controllers/authController');
const { rateLimit } = require('../middleware/rateLimit');

const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: (req) => String(req.body?.email || '').toLowerCase() });
const registerLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 10 });

router.post(
  '/register',
  registerLimit,
  [
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Please enter your full name'),
    body('email').trim().isEmail().withMessage('Please enter a valid email').normalizeEmail(),
    body('password').isLength({ min: 8, max: 72 }).withMessage('Password must be 8-72 characters'),
  ],
  validate,
  register
);

router.post(
  '/login',
  loginLimit,
  [
    body('email').trim().isEmail().withMessage('Please enter a valid email').normalizeEmail(),
    body('password').notEmpty().withMessage('Please enter your password'),
  ],
  validate,
  login
);

router.get('/me', protect, me);

module.exports = router;

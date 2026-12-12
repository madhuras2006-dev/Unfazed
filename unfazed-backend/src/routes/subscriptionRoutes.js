const router = require('express').Router();
const { body } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const c = require('../controllers/subscriptionController');

router.get('/tiers', c.listTiers); // public
router.get('/entitlements', protect, c.getEntitlements);
router.get('/', protect, c.getSubscription);
router.post('/change', protect, [body('tierKey').isString().isLength({ min: 1, max: 40 }).withMessage('Choose a plan')], validate, c.changePlan);

module.exports = router;

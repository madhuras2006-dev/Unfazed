const router = require('express').Router();
const { query } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const { requireFeature } = require('../middleware/entitlementMiddleware');
const c = require('../controllers/analyticsController');

router.use(protect);
const months = query('months').optional().isInt({ min: 1, max: 24 }).withMessage('months must be 1-24');

router.get('/overview', [months], validate, c.overview);
router.get('/advanced', [months], validate, requireFeature('advancedAnalytics'), c.advanced);

module.exports = router;

const router = require('express').Router();
const { body, param, query } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const { isValidTimezone } = require('../utils/time');
const { packageSizes } = require('../config/platform');
const c = require('../controllers/paymentController');

// ---------- Public / gateway ----------
router.get('/config', c.getConfig);
router.post('/webhook', c.webhook); // signature-checked against the raw body
router.post(
  '/verify',
  [
    body('paymentId').isMongoId(),
    body('razorpay_order_id').isString().isLength({ min: 5, max: 100 }),
    body('razorpay_payment_id').isString().isLength({ min: 5, max: 100 }),
    body('razorpay_signature').isString().isLength({ min: 10, max: 200 }),
  ],
  validate,
  c.verifyPayment
);
router.post('/demo/pay', [body('orderId').isString(), body('outcome').optional().isIn(['success', 'failure']), body('deliver').optional().isIn(['callback', 'webhook'])], validate, c.demoPay);
router.get('/public/:paymentId', [param('paymentId').isMongoId(), query('rt').isString().isLength({ min: 10, max: 100 })], validate, c.getPublicPayment);
router.get('/public/:paymentId/invoice', [param('paymentId').isMongoId(), query('rt').isString().isLength({ min: 10, max: 100 })], validate, c.downloadPublicInvoice);
router.get('/public/:slug/packages', c.listPublicPackages);
router.post(
  '/public/:slug/packages/:packageId/purchase',
  [
    param('packageId').isMongoId(),
    body('portalToken').optional({ values: 'falsy' }).isString().isLength({ min: 10, max: 100 }),
    body('client').if(body('portalToken').not().exists({ values: 'falsy' })).isObject().withMessage('Please enter your details'),
    body('client.name').if(body('portalToken').not().exists({ values: 'falsy' })).trim().isLength({ min: 2, max: 100 }).withMessage('Please enter your name'),
    body('client.email').if(body('portalToken').not().exists({ values: 'falsy' })).trim().isEmail().withMessage('Please enter a valid email').normalizeEmail(),
    body('client.timezone').if(body('portalToken').not().exists({ values: 'falsy' })).custom(isValidTimezone).withMessage('Choose a valid timezone'),
  ],
  validate,
  c.purchasePackage
);

// ---------- Therapist ----------
router.get('/summary', protect, c.getSummary);
router.get('/settings', protect, c.getSettings);
router.put(
  '/settings',
  protect,
  [
    body('legalName').optional().trim().isLength({ max: 120 }),
    body('address').optional().trim().isLength({ max: 300 }),
    body('gstin').optional({ values: 'falsy' }).trim().toUpperCase().matches(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/).withMessage('GSTIN looks invalid (15 characters, e.g. 29ABCDE1234F1Z5)'),
    body('gstRateBps').optional().isInt({ min: 0, max: 2800 }).withMessage('GST rate must be between 0% and 28%'),
    body('advanceBps').optional().isInt({ min: 0, max: 10000 }).withMessage('Advance must be between 0% and 100%'),
  ],
  validate,
  c.updateSettings
);

router.get('/packages', protect, c.listPackages);
router.get('/packages/sold', protect, c.listSoldPackages);
router.post(
  '/packages',
  protect,
  [
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Give the package a name'),
    body('sessionCount').isIn(packageSizes).withMessage(`Packages have ${packageSizes.join(', ')} sessions`),
    body('perSessionPricePaise').isInt({ min: 100, max: 10000000 }).withMessage('Enter the price per session'),
    body('validityDays').isInt({ min: 7, max: 730 }).withMessage('Validity must be 7 to 730 days'),
    body('description').optional().trim().isLength({ max: 300 }),
  ],
  validate,
  c.createPackage
);
router.patch(
  '/packages/:id',
  protect,
  [
    param('id').isMongoId(),
    body('name').optional().trim().isLength({ min: 2, max: 80 }),
    body('perSessionPricePaise').optional().isInt({ min: 100, max: 10000000 }),
    body('validityDays').optional().isInt({ min: 7, max: 730 }),
    body('active').optional().isBoolean(),
    body('description').optional().trim().isLength({ max: 300 }),
  ],
  validate,
  c.updatePackage
);

router.get('/', protect, [query('status').optional().isIn(['created', 'paid', 'failed', 'refunded', 'expired']), query('clientId').optional().isMongoId()], validate, c.listPayments);
router.get('/:id/invoice', protect, [param('id').isMongoId()], validate, c.therapistInvoice);
router.post('/:id/refund', protect, [param('id').isMongoId()], validate, c.refund);

module.exports = router;

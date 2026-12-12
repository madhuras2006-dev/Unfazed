const router = require('express').Router();
const { body, param } = require('express-validator');
const validate = require('../middleware/validate');
const c = require('../controllers/portalController');

const text = (field, max) => body(field).optional({ values: 'falsy' }).trim().isLength({ max }).withMessage(`${field} is too long`);

const tokenParam = param('token').isString().isLength({ min: 10, max: 100 });
router.get('/:token/notes', [tokenParam], validate, c.listNotes);
router.get('/:token/messages', [tokenParam], validate, c.listMessages);
router.get('/:token/payments', [tokenParam], validate, c.listPayments);
router.get('/:token/payments/:paymentId/invoice', [tokenParam, param('paymentId').isMongoId()], validate, c.downloadInvoice);
router.get('/:token/packages', [tokenParam], validate, c.listOffers);

router.get('/:token', [param('token').isString().isLength({ min: 10, max: 100 })], validate, c.getPortal);

router.post(
  '/:token/intake',
  [
    param('token').isString().isLength({ min: 10, max: 100 }),
    body('consent').equals('true').withMessage('You must agree to the consent statement to continue'),
    body('presentingConcern').trim().isLength({ min: 10, max: 3000 }).withMessage('Please tell us a little about what brings you here (at least 10 characters)'),
    body('demographics').isObject().withMessage('Please fill in your details'),
    body('demographics.dateOfBirth').optional({ values: 'falsy' }).isISO8601().withMessage('Enter a valid date of birth'),
    body('demographics.emergencyContactName').trim().isLength({ min: 2, max: 100 }).withMessage('Please add an emergency contact name'),
    body('demographics.emergencyContactPhone').trim().isLength({ min: 6, max: 30 }).withMessage('Please add an emergency contact phone number'),
    text('demographics.gender', 40),
    text('demographics.occupation', 100),
    text('demographics.city', 80),
    text('history.previousTherapyDetails', 1000),
    text('history.medications', 1000),
    text('history.medicalHistory', 1500),
    text('history.familyHistory', 1500),
    text('phone', 30),
  ],
  validate,
  c.submitIntake
);

module.exports = router;

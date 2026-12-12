const router = require('express').Router();
const { body, param, query } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const { isValidTimezone } = require('../utils/time');
const c = require('../controllers/schedulingController');
const { rateLimit } = require('../middleware/rateLimit');
const bookingLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 30 });

const timeRule = (field) => body(field).matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('Use a time like 09:30');
const tzRule = (field) => body(field).custom(isValidTimezone).withMessage('Choose a valid timezone');
const dateQuery = (field) => query(field).optional().matches(/^\d{4}-\d{2}-\d{2}$/).withMessage(`${field} must look like 2026-03-31`);

// ---------- Public (clients, no login) ----------
router.get(
  '/public/:slug/slots',
  [query('serviceId').isMongoId().withMessage('Choose a session type'), dateQuery('from'), dateQuery('to')],
  validate,
  c.getPublicSlots
);

router.post(
  '/public/:slug/book',
  bookingLimit,
  [
    body('serviceId').isMongoId().withMessage('Choose a session type'),
    body('startAt').isISO8601().withMessage('Choose a time slot'),
    body('portalToken').optional({ values: 'falsy' }).isString().isLength({ min: 10, max: 100 }),
    body('usePackage').optional().isBoolean(),
    body('client').if(body('portalToken').not().exists({ values: 'falsy' })).isObject().withMessage('Please enter your details'),
    body('client.name').if(body('portalToken').not().exists({ values: 'falsy' })).trim().isLength({ min: 2, max: 100 }).withMessage('Please enter your name'),
    body('client.email').if(body('portalToken').not().exists({ values: 'falsy' })).trim().isEmail().withMessage('Please enter a valid email').normalizeEmail(),
    body('client.phone').optional({ values: 'falsy' }).trim().isLength({ max: 30 }).withMessage('Phone number is too long'),
    body('client.timezone').if(body('portalToken').not().exists({ values: 'falsy' })).custom(isValidTimezone).withMessage('Choose a valid timezone'),
  ],
  validate,
  c.bookSession
);

router.post(
  '/public/:slug/waitlist',
  [
    body('serviceId').isMongoId().withMessage('Choose a session type'),
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Please enter your name'),
    body('email').trim().isEmail().withMessage('Please enter a valid email').normalizeEmail(),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ max: 30 }),
    body('note').optional({ values: 'falsy' }).trim().isLength({ max: 300 }),
  ],
  validate,
  c.joinWaitlist
);

// ---------- Therapist (login required) ----------
router.use(protect);

router.get('/availability', c.getAvailability);

router.put(
  '/availability',
  [
    tzRule('timezone').optional(),
    body('weeklyTemplate').optional().isArray({ max: 50 }),
    body('weeklyTemplate.*.dayOfWeek').isInt({ min: 0, max: 6 }),
    timeRule('weeklyTemplate.*.startTime'),
    timeRule('weeklyTemplate.*.endTime'),
    body('weeklyTemplate').optional().custom((list) => list.every((w) => w.startTime < w.endTime)).withMessage('Each availability window must end after it starts'),
    body('overrides').optional().isArray({ max: 200 }),
    body('overrides.*.date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Override dates must look like 2026-03-31'),
    body('overrides.*.type').isIn(['open', 'blocked']),
    body('overrides.*.startTime').optional({ values: 'falsy' }).matches(/^([01]\d|2[0-3]):[0-5]\d$/),
    body('overrides.*.endTime').optional({ values: 'falsy' }).matches(/^([01]\d|2[0-3]):[0-5]\d$/),
    body('overrides').optional().custom((list) => list.every((o) => {
      if (o.type === 'open') return o.startTime && o.endTime && o.startTime < o.endTime;
      if (o.startTime || o.endTime) return o.startTime && o.endTime && o.startTime < o.endTime;
      return true;
    })).withMessage('Extra hours need a start and end time; blocked times need both or neither'),
    body('bufferMinutes').optional().isInt({ min: 0, max: 60 }).custom((v) => v % 5 === 0).withMessage('Buffer must be 0-60 minutes in steps of 5'),
    body('slotStepMinutes').optional().isIn([15, 30, 60]).withMessage('Slot spacing must be 15, 30 or 60 minutes'),
    body('minNoticeHours').optional().isInt({ min: 0, max: 168 }),
    body('maxAdvanceDays').optional().isInt({ min: 1, max: 180 }),
  ],
  validate,
  c.updateAvailability
);

router.get('/sessions', [query('from').optional().isISO8601(), query('to').optional().isISO8601()], validate, c.listSessions);
router.patch(
  '/sessions/:id',
  [param('id').isMongoId(), body('status').isIn(['cancelled', 'completed', 'no_show']).withMessage('Invalid status')],
  validate,
  c.updateSessionStatus
);

router.get('/waitlist', c.listWaitlist);
router.delete('/waitlist/:id', [param('id').isMongoId()], validate, c.removeWaitlistEntry);

module.exports = router;

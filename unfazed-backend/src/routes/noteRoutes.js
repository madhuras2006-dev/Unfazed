const router = require('express').Router();
const { body, param, query } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const c = require('../controllers/noteController');

router.use(protect); // therapists only. Clients never use these routes.

const fields = [
  body('title').optional().trim().isLength({ max: 150 }).withMessage('Title can be up to 150 characters'),
  body('type').optional().isIn(['private', 'shared']).withMessage('Note type must be private or shared'),
  body('format').optional().isIn(['freeform', 'soap', 'dap']),
  body('contentHtml').optional().isString().isLength({ max: 100000 }).withMessage('This note is too long'),
];

router.get('/', [query('clientId').optional().isMongoId(), query('type').optional().isIn(['private', 'shared']), query('sessionId').optional().isMongoId()], validate, c.listNotes);
router.post('/', [body('clientId').isMongoId().withMessage('Choose a client'), body('sessionId').optional({ values: 'falsy' }).isMongoId(), ...fields], validate, c.createNote);
router.get('/:id', [param('id').isMongoId()], validate, c.getNote);
router.put('/:id', [param('id').isMongoId(), ...fields], validate, c.updateNote);

module.exports = router;

const router = require('express').Router();
const { param } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const c = require('../controllers/chatController');

router.use(protect);
router.get('/conversations', c.listConversations);
router.get('/:clientId/messages', [param('clientId').isMongoId()], validate, c.getMessages);
module.exports = router;

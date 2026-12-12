const router = require('express').Router();
const { query } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');
const Notification = require('../models/Notification');

router.use(protect);

// The therapist's own notification log/queue (what was sent, what is scheduled).
router.get('/', [query('status').optional().isString(), query('event').optional().isString()], validate, async (req, res) => {
  const filter = { therapist: req.therapist._id };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.event) filter.event = req.query.event;
  const items = await Notification.find(filter).sort({ createdAt: -1 }).limit(150).populate('client', 'name');
  const counts = await Notification.aggregate([{ $match: { therapist: req.therapist._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  res.json({
    success: true,
    counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
    notifications: items.map((n) => ({ id: n._id, event: n.event, channel: n.channel, recipientRole: n.recipientRole, to: n.to, subject: n.subject, body: n.body, status: n.status, sendAt: n.sendAt, sentAt: n.sentAt, createdAt: n.createdAt, clientName: n.client?.name || null })),
  });
});

module.exports = router;

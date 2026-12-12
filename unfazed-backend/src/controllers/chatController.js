const Client = require('../models/Client');
const Message = require('../models/Message');
const { ApiError } = require('../middleware/errorHandler');
const { serialize } = require('../sockets/chatSocket');

exports.listConversations = async (req, res) => {
  const rows = await Client.aggregate([
    { $match: { therapist: req.therapist._id } },
    {
      $lookup: {
        from: 'messages',
        let: { cid: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$client', '$$cid'] }, therapist: req.therapist._id } },
          { $sort: { createdAt: 1 } },
          { $group: { _id: null, last: { $last: '$$ROOT' }, count: { $sum: 1 }, unread: { $sum: { $cond: [{ $and: [{ $eq: ['$sender', 'client'] }, { $not: ['$readAt'] }] }, 1, 0] } } } },
        ],
        as: 'chat',
      },
    },
    { $unwind: { path: '$chat', preserveNullAndEmptyArrays: true } },
    { $sort: { 'chat.last.createdAt': -1, name: 1 } },
    { $project: { name: 1, status: 1, unread: { $ifNull: ['$chat.unread', 0] }, messageCount: { $ifNull: ['$chat.count', 0] }, lastMessage: { body: '$chat.last.body', sender: '$chat.last.sender', createdAt: '$chat.last.createdAt' } } },
    { $limit: 300 },
  ]);
  res.json({ success: true, conversations: rows.map((r) => ({ clientId: r._id, name: r.name, status: r.status, unread: r.unread, messageCount: r.messageCount, lastMessage: r.lastMessage?.createdAt ? r.lastMessage : null })) });
};

exports.getMessages = async (req, res) => {
  const client = await Client.findOne({ _id: req.params.clientId, therapist: req.therapist._id });
  if (!client) throw new ApiError(404, 'Client not found');
  const messages = await Message.find({ therapist: req.therapist._id, client: client._id }).sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, client: { id: client._id, name: client.name }, messages: messages.reverse().map(serialize) });
};

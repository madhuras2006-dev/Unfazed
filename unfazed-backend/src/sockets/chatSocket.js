const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const Therapist = require('../models/Therapist');
const Client = require('../models/Client');
const Message = require('../models/Message');
const { hashToken } = require('../utils/tokens');
const { notify } = require('../services/notificationService');

const convRoom = (therapistId, clientId) => `conv:${therapistId}:${clientId}`;
const therapistRoom = (therapistId) => `therapist:${therapistId}`;
const MAX_BODY = 2000;
const RATE = { windowMs: 10000, max: 20 }; // messages per socket per window

const serialize = (m) => ({ id: String(m._id), sender: m.sender, body: m.body, createdAt: m.createdAt, readAt: m.readAt || null });

/**
 * Who is connecting? Proven by a secret, never by what the browser claims.
 *  therapist : their login JWT
 *  client    : their private link token
 */
async function authenticate(auth = {}) {
  if (auth.role === 'therapist') {
    let payload;
    try { payload = jwt.verify(String(auth.token || ''), process.env.JWT_SECRET); } catch (e) { return null; }
    const t = await Therapist.findById(payload.id).select('_id');
    return t ? { role: 'therapist', therapistId: String(t._id) } : null;
  }
  if (auth.role === 'client') {
    if (!auth.token) return null;
    const c = await Client.findOne({ portalTokenHash: hashToken(String(auth.token)) }).select('_id therapist');
    return c ? { role: 'client', therapistId: String(c.therapist), clientId: String(c._id) } : null;
  }
  return null;
}

function initChat(httpServer, { origins } = {}) {
  const io = new Server(httpServer, {
    cors: { origin: origins || (process.env.FRONTEND_URL || 'http://localhost:5173').split(','), credentials: true },
    maxHttpBufferSize: 1e5,
  });

  io.use(async (socket, next) => {
    const who = await authenticate(socket.handshake.auth).catch(() => null);
    if (!who) return next(new Error('unauthorized'));
    socket.data = { ...who, joined: new Set(), sends: [] };
    return next();
  });

  io.on('connection', (socket) => {
    const d = socket.data;
    if (d.role === 'therapist') socket.join(therapistRoom(d.therapistId));
    if (d.role === 'client') { socket.join(convRoom(d.therapistId, d.clientId)); d.joined.add(d.clientId); }

    // A therapist opens a conversation with one of THEIR clients.
    socket.on('conversation:join', async ({ clientId } = {}, ack = () => {}) => {
      if (d.role !== 'therapist') return ack({ ok: false, error: 'Not allowed' });
      const ok = /^[a-f\d]{24}$/i.test(String(clientId)) && (await Client.exists({ _id: clientId, therapist: d.therapistId }));
      if (!ok) return ack({ ok: false, error: 'Client not found' });
      socket.join(convRoom(d.therapistId, clientId)); d.joined.add(String(clientId));
      return ack({ ok: true });
    });

    socket.on('message:send', async ({ clientId, body } = {}, ack = () => {}) => {
      try {
        const cid = d.role === 'client' ? d.clientId : String(clientId);
        if (!d.joined.has(cid)) return ack({ ok: false, error: 'Open the conversation first' });
        const text = typeof body === 'string' ? body.trim() : '';
        if (!text || text.length > MAX_BODY) return ack({ ok: false, error: `Messages must be 1-${MAX_BODY} characters` });
        const now = Date.now();
        d.sends = d.sends.filter((t) => now - t < RATE.windowMs);
        if (d.sends.length >= RATE.max) return ack({ ok: false, error: 'You are sending messages too fast. Please slow down' });
        d.sends.push(now);

        const message = await Message.create({ therapist: d.therapistId, client: cid, sender: d.role, body: text });
        const payload = serialize(message);
        io.to(convRoom(d.therapistId, cid)).emit('message:new', { clientId: cid, message: payload });
        io.to(therapistRoom(d.therapistId)).emit('inbox:update', { clientId: cid, message: payload });

        // If the other person is not connected, email them (throttled inside the notification service).
        const recipient = d.role === 'client' ? 'therapist' : 'client';
        const inRoom = await io.in(convRoom(d.therapistId, cid)).fetchSockets();
        if (!inRoom.some((s) => s.data.role === recipient)) notify('chat.message', { therapistId: d.therapistId, clientId: cid, to: recipient });
        return ack({ ok: true, message: payload });
      } catch (err) {
        return ack({ ok: false, error: 'Could not send your message' });
      }
    });

    socket.on('typing', ({ clientId, typing } = {}) => {
      const cid = d.role === 'client' ? d.clientId : String(clientId);
      if (d.joined.has(cid)) socket.to(convRoom(d.therapistId, cid)).emit('typing', { clientId: cid, from: d.role, typing: Boolean(typing) });
    });

    // Read receipts: marks messages from the OTHER side as read.
    socket.on('messages:read', async ({ clientId } = {}, ack = () => {}) => {
      const cid = d.role === 'client' ? d.clientId : String(clientId);
      if (!d.joined.has(cid)) return ack({ ok: false });
      const other = d.role === 'client' ? 'therapist' : 'client';
      const at = new Date();
      const r = await Message.updateMany({ therapist: d.therapistId, client: cid, sender: other, readAt: { $exists: false } }, { $set: { readAt: at } });
      if (r.modifiedCount) io.to(convRoom(d.therapistId, cid)).emit('messages:read', { clientId: cid, by: d.role, at });
      return ack({ ok: true, count: r.modifiedCount });
    });
  });
  return io;
}

module.exports = { initChat, serialize };

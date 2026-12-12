const SessionNote = require('../models/SessionNote');
const Client = require('../models/Client');
const Session = require('../models/Session');
const { ApiError } = require('../middleware/errorHandler');
const { clean, serializeForTherapist } = require('../services/noteService');
const { assertAccess } = require('../services/entitlementService');
const isTemplate = (f) => ['soap', 'dap'].includes(f);

async function ownClient(req, clientId) {
  const client = await Client.findOne({ _id: clientId, therapist: req.therapist._id });
  if (!client) throw new ApiError(404, 'Client not found');
  return client;
}

async function ownSession(req, sessionId, clientId) {
  if (!sessionId) return null;
  const s = await Session.findOne({ _id: sessionId, therapist: req.therapist._id, client: clientId });
  if (!s) throw new ApiError(404, 'Session not found for this client');
  return s;
}

// Every route below sits behind `protect` and always filters by the logged-in therapist.
exports.listNotes = async (req, res) => {
  const filter = { therapist: req.therapist._id };
  if (req.query.clientId) filter.client = req.query.clientId;
  if (req.query.type) filter.type = req.query.type;
  if (req.query.sessionId) filter.session = req.query.sessionId;
  const notes = await SessionNote.find(filter).sort({ createdAt: -1 }).limit(300).populate('client', 'name');
  res.json({ success: true, notes: notes.map(serializeForTherapist) });
};

exports.getNote = async (req, res) => {
  const note = await SessionNote.findOne({ _id: req.params.id, therapist: req.therapist._id }).populate('client', 'name');
  if (!note) throw new ApiError(404, 'Note not found');
  res.json({ success: true, note: serializeForTherapist(note) });
};

exports.createNote = async (req, res) => {
  if (isTemplate(req.body.format)) await assertAccess(req.therapist._id, 'noteTemplates');
  const client = await ownClient(req, req.body.clientId);
  const session = await ownSession(req, req.body.sessionId, client._id);
  const note = await SessionNote.create({
    therapist: req.therapist._id,
    client: client._id,
    session: session?._id,
    type: req.body.type || 'private', // safest default
    format: req.body.format || 'freeform',
    title: req.body.title || '',
    contentHtml: clean(req.body.contentHtml),
  });
  note.client = client;
  res.status(201).json({ success: true, note: serializeForTherapist(note) });
};

exports.updateNote = async (req, res) => {
  const note = await SessionNote.findOne({ _id: req.params.id, therapist: req.therapist._id }).populate('client', 'name');
  if (!note) throw new ApiError(404, 'Note not found');
  // Switching a note TO a template needs the feature; editing a note that already has one does not.
  if (req.body.format !== undefined && req.body.format !== note.format && isTemplate(req.body.format)) await assertAccess(req.therapist._id, 'noteTemplates');
  ['title', 'type', 'format'].forEach((k) => { if (req.body[k] !== undefined) note[k] = req.body[k]; });
  if (req.body.contentHtml !== undefined) note.contentHtml = clean(req.body.contentHtml);
  await note.save();
  res.json({ success: true, note: serializeForTherapist(note) });
};

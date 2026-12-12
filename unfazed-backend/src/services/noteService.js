const sanitizeHtml = require('sanitize-html');
const SessionNote = require('../models/SessionNote');

// Notes are rich text typed in the editor. We keep only simple formatting tags and drop everything else
// (scripts, event handlers, links, images), so stored notes can never carry active content.
const SANITIZE = {
  allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'hr'],
  allowedAttributes: {},
};
const clean = (html) => sanitizeHtml(String(html || ''), SANITIZE);

/** What a THERAPIST sees. */
function serializeForTherapist(note) {
  return {
    id: note._id,
    clientId: note.client._id || note.client,
    clientName: note.client.name,
    sessionId: note.session ? note.session._id || note.session : null,
    type: note.type,
    format: note.format,
    title: note.title,
    contentHtml: clean(note.contentHtml),
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

/**
 * What a CLIENT may see. This is the ONLY serializer used on client-facing routes.
 * It is a whitelist, it never includes the type or internal ids, and it refuses to
 * serialize anything that is not a shared note, even if a bug upstream passed one in.
 */
function serializeForClient(note) {
  if (note.type !== 'shared') throw new Error('Refusing to serialize a non-shared note for a client');
  return { id: note._id, title: note.title, format: note.format, contentHtml: clean(note.contentHtml), createdAt: note.createdAt, updatedAt: note.updatedAt };
}

/** The ONLY query client-facing code may use to read notes: type is forced to "shared" here. */
async function listSharedForClient(clientId) {
  const notes = await SessionNote.find({ client: clientId, type: 'shared' }).sort({ createdAt: -1 }).limit(200);
  return notes.map(serializeForClient);
}

module.exports = { clean, serializeForTherapist, serializeForClient, listSharedForClient };

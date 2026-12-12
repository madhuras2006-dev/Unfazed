import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import NoteEditor from '../../components/notes/NoteEditor.jsx';
import SoapTemplate, { TEMPLATES } from '../../components/notes/SoapTemplate.jsx';
import Modal from '../../components/common/Modal.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { fmtDateTime } from '../../utils/time.js';
import useEntitlement from '../../hooks/useEntitlement.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const sel = 'rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm';
const Badge = ({ type }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${type === 'private' ? 'bg-pine-900 text-white' : 'bg-marigold-300/60 text-pine-900'}`}>{type === 'private' ? 'Private' : 'Shared'}</span>
);
const blank = (clientId = '') => ({ id: null, clientId, sessionId: '', type: 'private', format: 'freeform', title: '', contentHtml: '' });

export default function Notes() {
  const templates = useEntitlement('noteTemplates');
  const [params, setParams] = useSearchParams();
  const [clients, setClients] = useState([]);
  const [notes, setNotes] = useState(null);
  const [filterClient, setFilterClient] = useState(params.get('client') || '');
  const [filterType, setFilterType] = useState('');
  const [draft, setDraft] = useState(params.get('new') ? blank(params.get('client') || '') : null);
  const [editorKey, setEditorKey] = useState(0);
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmShare, setConfirmShare] = useState(false);
  const editorRef = useRef(null);
  const original = useRef(null);

  const loadNotes = useCallback(async () => {
    try {
      const r = await api.get('/notes', { params: { clientId: filterClient || undefined, type: filterType || undefined } });
      setNotes(r.data.notes);
    } catch (e) { setError(e.userMessage); }
  }, [filterClient, filterType]);
  useEffect(() => { loadNotes(); }, [loadNotes]);
  useEffect(() => { api.get('/clients').then((r) => setClients(r.data.clients)).catch((e) => setError(e.userMessage)); }, []);

  // Sessions of the chosen client, so a note can be linked to one.
  useEffect(() => {
    if (!draft?.clientId) { setSessions([]); return; }
    api.get(`/clients/${draft.clientId}`).then((r) => setSessions(r.data.sessions.filter((s) => s.status !== 'cancelled'))).catch(() => setSessions([]));
  }, [draft?.clientId]);

  const open = (note) => {
    setSaved(''); setError('');
    const d = note ? { id: note.id, clientId: note.clientId, sessionId: note.sessionId || '', type: note.type, format: note.format, title: note.title, contentHtml: note.contentHtml } : blank(filterClient);
    original.current = d.type;
    setDraft(d); setEditorKey((k) => k + 1);
  };
  const close = () => { setDraft(null); setParams({}); };
  const set = (patch) => { setSaved(''); setDraft((d) => ({ ...d, ...patch })); };

  const chooseFormat = (format) => {
    const isEmpty = !draft.contentHtml || draft.contentHtml === '<p></p>';
    set({ format, ...(isEmpty && format !== 'freeform' ? { contentHtml: TEMPLATES[format].html } : {}) });
    if (isEmpty && format !== 'freeform') setEditorKey((k) => k + 1);
  };

  const persist = async () => {
    setSaving(true); setError(''); setConfirmShare(false);
    try {
      const body = { title: draft.title, type: draft.type, format: draft.format, contentHtml: draft.contentHtml };
      const r = draft.id
        ? await api.put(`/notes/${draft.id}`, body)
        : await api.post('/notes', { ...body, clientId: draft.clientId, sessionId: draft.sessionId || undefined });
      original.current = r.data.note.type;
      setDraft((d) => ({ ...d, id: r.data.note.id }));
      setSaved(r.data.note.type === 'shared' ? 'Saved. The client can read this note in their portal.' : 'Saved. Only you can see this note.');
      loadNotes();
    } catch (e) { setError(e.response?.data?.details?.[0]?.message || e.userMessage); } finally { setSaving(false); }
  };

  const save = () => {
    if (!draft.clientId) return setError('Choose which client this note is for');
    // Making something visible to a client must be a deliberate act.
    if (draft.type === 'shared' && original.current !== 'shared') return setConfirmShare(true);
    return persist();
  };

  const clientName = (id) => clients.find((c) => c.id === id)?.name || 'client';

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="font-display text-3xl font-bold text-pine-900">Notes</h1><p className="mt-1 text-slate-soft">Private notes are only for you. Shared notes appear in the client's portal.</p></div>
        <Button onClick={() => open(null)}>New note</Button>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <select aria-label="Filter by client" value={filterClient} onChange={(e) => setFilterClient(e.target.value)} className={sel}>
          <option value="">All clients</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Filter by type" value={filterType} onChange={(e) => setFilterType(e.target.value)} className={sel}>
          <option value="">Private and shared</option><option value="private">Private only</option><option value="shared">Shared only</option>
        </select>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className={draft ? 'hidden lg:block' : ''}>
          {!notes ? <PageLoader /> : notes.length === 0 ? (
            <EmptyState title="No notes yet" action={<Button onClick={() => open(null)}>Write a note</Button>}>Write notes after sessions. Choose whether each one stays private or is shared with your client.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {notes.map((n) => (
                <li key={n.id}>
                  <button onClick={() => open(n)} className={`w-full rounded-xl border p-4 text-left hover:border-moss-500 ${draft?.id === n.id ? 'border-pine-900 bg-mist-100' : 'border-mist-200 bg-white'}`}>
                    <div className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-pine-900">{n.title || 'Untitled note'}</span><Badge type={n.type} /></div>
                    <p className="mt-1 text-xs text-slate-soft">{n.clientName} - {fmtDateTime(n.updatedAt, tz)}{n.format !== 'freeform' ? ` - ${n.format.toUpperCase()}` : ''}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          {!draft ? (
            <div className="hidden rounded-2xl border border-dashed border-mist-400 bg-white p-10 text-center text-sm text-slate-soft lg:block">Select a note, or start a new one.</div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-mist-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-pine-900">{draft.id ? 'Edit note' : 'New note'}</h2>
                <Button variant="ghost" size="sm" onClick={close}>Close</Button>
              </div>
              <Alert type="error">{error}</Alert>
              <Alert type="success">{saved}</Alert>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="note-client" className="block text-sm font-medium text-pine-900">Client</label>
                  <select id="note-client" value={draft.clientId} disabled={Boolean(draft.id)} onChange={(e) => set({ clientId: e.target.value, sessionId: '' })} className={`${sel} mt-1.5 w-full disabled:bg-mist-100`}>
                    <option value="">Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="note-session" className="block text-sm font-medium text-pine-900">Linked session (optional)</label>
                  <select id="note-session" value={draft.sessionId} disabled={Boolean(draft.id) || !draft.clientId} onChange={(e) => set({ sessionId: e.target.value })} className={`${sel} mt-1.5 w-full disabled:bg-mist-100`}>
                    <option value="">Not linked</option>{sessions.map((s) => <option key={s.id} value={s.id}>{fmtDateTime(s.startAt, tz)}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="note-title" className="block text-sm font-medium text-pine-900">Title</label>
                <input id="note-title" value={draft.title} maxLength={150} onChange={(e) => set({ title: e.target.value })} className={`${sel} mt-1.5 w-full`} placeholder="e.g. Session 4 - sleep and work stress" />
              </div>

              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-pine-900">Who can read this?</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[['private', 'Private', 'Only you. Never shown to the client.'], ['shared', 'Shared with client', 'The client can read it in their portal.']].map(([val, label, help]) => (
                    <label key={val} className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm ${draft.type === val ? 'border-pine-900 bg-mist-100' : 'border-mist-200'}`}>
                      <input type="radio" name="note-type" value={val} checked={draft.type === val} onChange={() => set({ type: val })} className="mt-1" />
                      <span><span className="block font-semibold text-pine-900">{label}</span><span className="text-slate-soft">{help}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <SoapTemplate format={draft.format} onChange={chooseFormat} locked={!templates.allowed && draft.format === 'freeform'} onLockedClick={templates.showUpgrade} />
              <NoteEditor key={editorKey} value={draft.contentHtml} onChange={(html) => set({ contentHtml: html })} editorRef={editorRef} />
              <div className="flex items-center gap-3">
                <Button onClick={save} loading={saving}>Save note</Button>
                {draft.type === 'private' && <span className="text-xs text-slate-soft">Private: only you can see this.</span>}
              </div>
            </div>
          )}
        </div>
      </div>

      <Modal open={confirmShare} onClose={() => setConfirmShare(false)} title="Share this note?"
        footer={<><Button variant="secondary" onClick={() => setConfirmShare(false)}>Keep it private</Button><Button onClick={persist} loading={saving}>Share with {clientName(draft?.clientId)}</Button></>}>
        <p className="text-sm text-slate-soft">{clientName(draft?.clientId)} will be able to read this note in their client page. Check that it contains nothing you want to keep private. You can make it private again later.</p>
      </Modal>
    </div>
  );
}

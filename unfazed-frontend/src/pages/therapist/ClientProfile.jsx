import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import CopyField from '../../components/common/CopyField.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { StatusBadge, Tags } from '../../components/crm/ClientTable.jsx';
import { fmtDateTime, fmtDate } from '../../utils/time.js';
import { splitList, formatPrice } from '../../utils/format.js';
import { openTherapistInvoice } from '../../utils/download.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const STATUS = { confirmed: 'Upcoming', completed: 'Completed', no_show: 'No-show', cancelled: 'Cancelled', pending_payment: 'Awaiting payment' };

const Row = ({ label, value }) => value ? (<div><dt className="text-xs text-slate-soft">{label}</dt><dd className="whitespace-pre-line text-sm text-ink">{value}</dd></div>) : null;

export default function ClientProfile() {
  const { id } = useParams();
  const { therapist } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [newLink, setNewLink] = useState('');
  const [tagText, setTagText] = useState('');
  const [notes, setNotes] = useState([]);

  const load = () => api.get(`/clients/${id}`).then((r) => { setData(r.data); setTagText(r.data.client.tags.join(', ')); }).catch((e) => setError(e.response?.status === 404 ? 'Client not found.' : e.userMessage));
  useEffect(() => { load(); api.get('/notes', { params: { clientId: id } }).then((r) => setNotes(r.data.notes)).catch(() => setNotes([])); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = async (body, msg) => {
    try { await api.patch(`/clients/${id}`, body); setNotice(msg); await load(); } catch (e) { setError(e.userMessage); }
  };
  const regenerate = async (email = false) => {
    try { const r = await api.post(`/clients/${id}/intake-link`, { email });
      if (email) setNotice('A new private link was emailed to the client. Old links no longer work.'); setNewLink(`${window.location.origin}/${therapist.slug}/intake/${r.data.intakeToken}`); } catch (e) { setError(e.userMessage); }
  };

  if (error && !data) return <div className="space-y-4"><Alert type="error">{error}</Alert><Button to="/dashboard/clients" variant="secondary">Back to clients</Button></div>;
  if (!data) return <PageLoader />;
  const { client, sessions, consents, payments = [], packages = [] } = data;
  const intake = client.intake;
  const completed = sessions.filter((s) => s.status === 'completed').length;

  return (
    <div className="space-y-6">
      <Link to="/dashboard/clients" className="text-sm font-medium text-pine-900 underline">‹ All clients</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-pine-900">{client.name}</h1>
          <p className="mt-1 text-slate-soft">{client.email}{client.phone ? ` - ${client.phone}` : ''} - timezone {client.timezone}</p>
          <div className="mt-3 flex items-center gap-3"><StatusBadge status={client.status} /><Tags tags={client.tags} /></div>
        </div>
        <Button variant="secondary" onClick={() => patch({ status: client.status === 'active' ? 'inactive' : 'active' }, `Marked ${client.status === 'active' ? 'inactive' : 'active'}`)}>
          Mark {client.status === 'active' ? 'inactive' : 'active'}
        </Button>
      </div>
      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      <dl className="grid grid-cols-3 gap-4 rounded-2xl border border-mist-200 bg-white p-5 text-center">
        <div><dt className="text-xs text-slate-soft">Total sessions</dt><dd className="font-display text-2xl font-bold text-pine-900">{sessions.filter((s) => s.status !== 'cancelled').length}</dd></div>
        <div><dt className="text-xs text-slate-soft">Completed</dt><dd className="font-display text-2xl font-bold text-pine-900">{completed}</dd></div>
        <div><dt className="text-xs text-slate-soft">Client since</dt><dd className="font-display text-2xl font-bold text-pine-900">{fmtDate(client.createdAt, tz)}</dd></div>
      </dl>

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="sessions-h">
        <h2 id="sessions-h" className="font-display text-xl font-bold text-pine-900">Session history</h2>
        {sessions.length === 0 ? <p className="mt-3 text-sm text-slate-soft">No sessions yet.</p> : (
          <ul className="mt-3 divide-y divide-mist-100">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span><strong className="text-pine-900">{fmtDateTime(s.startAt, tz)}</strong> - {s.service.name} ({s.service.durationMinutes} min)</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.status === 'completed' ? 'bg-success-soft text-pine-800' : (s.status === 'confirmed' || s.status === 'pending_payment') ? 'bg-marigold-300/50 text-pine-900' : s.status === 'no_show' ? 'bg-danger-soft text-danger' : 'bg-mist-200 text-slate-soft'}`}>{STATUS[s.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="pay-h">
        <h2 id="pay-h" className="font-display text-xl font-bold text-pine-900">Payment history</h2>
        {payments.length === 0 ? <p className="mt-3 text-sm text-slate-soft">No payments yet.</p> : (
          <ul className="mt-3 divide-y divide-mist-100">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span><strong className="text-pine-900">{p.description}</strong><span className="block text-xs text-slate-soft">{fmtDate(p.paidAt || p.createdAt, tz)}{p.invoiceNumber ? ` - ${p.invoiceNumber}` : ''}{p.requiresAttention ? ' - needs attention' : ''}</span></span>
                <span className="flex items-center gap-3"><span className="font-semibold text-pine-900">{formatPrice(p.amountPaise)}</span>
                  <span className="rounded-full bg-mist-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-pine-800">{p.status === 'created' ? 'awaiting payment' : p.status}</span>
                  {p.invoiceNumber && <Button size="sm" variant="ghost" onClick={() => openTherapistInvoice(p.id).catch((e) => setError(e.userMessage))}>Invoice</Button>}</span>
              </li>))}
          </ul>
        )}
        {packages.length > 0 && (
          <div className="mt-5 border-t border-mist-100 pt-4"><p className="text-sm font-semibold text-pine-900">Packages</p>
            <ul className="mt-2 space-y-1 text-sm text-slate-soft">{packages.map((cp) => <li key={cp.id}>{cp.name}: {cp.sessionsUsed} of {cp.sessionsTotal} used - {cp.status}{cp.expiresAt ? `, expires ${fmtDate(cp.expiresAt, tz)}` : ''}</li>)}</ul></div>
        )}
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="notes-h">
        <div className="flex items-center justify-between gap-3"><h2 id="notes-h" className="font-display text-xl font-bold text-pine-900">Notes</h2><Button to={`/dashboard/notes?client=${client.id}&new=1`} size="sm">New note</Button></div>
        {notes.length === 0 ? <p className="mt-3 text-sm text-slate-soft">No notes yet.</p> : (
          <ul className="mt-3 divide-y divide-mist-100">
            {notes.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <Link to={`/dashboard/notes?client=${client.id}`} className="font-semibold text-pine-900 hover:underline">{n.title || 'Untitled note'}</Link>
                <span className="flex items-center gap-2 text-xs text-slate-soft">{fmtDate(n.updatedAt, tz)}<span className={`rounded-full px-2 py-0.5 font-semibold ${n.type === 'private' ? 'bg-pine-900 text-white' : 'bg-marigold-300/60 text-pine-900'}`}>{n.type === 'private' ? 'Private' : 'Shared'}</span></span>
              </li>))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="intake-h">
        <h2 id="intake-h" className="font-display text-xl font-bold text-pine-900">Intake form</h2>
        {intake?.submittedAt ? (
          <div className="mt-4 space-y-5">
            <p className="text-sm text-slate-soft">Submitted {fmtDateTime(intake.submittedAt, tz)}</p>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Row label="Date of birth" value={intake.demographics?.dateOfBirth && fmtDate(intake.demographics.dateOfBirth, 'UTC')} />
              <Row label="Gender" value={intake.demographics?.gender} />
              <Row label="Occupation" value={intake.demographics?.occupation} />
              <Row label="City" value={intake.demographics?.city} />
              <Row label="Emergency contact" value={[intake.demographics?.emergencyContactName, intake.demographics?.emergencyContactPhone].filter(Boolean).join(' - ')} />
            </dl>
            <dl className="space-y-4 border-t border-mist-100 pt-4">
              <Row label="Presenting concern" value={intake.presentingConcern} />
              <Row label="Previous therapy" value={intake.history?.previousTherapy ? `Yes. ${intake.history.previousTherapyDetails || ''}` : 'No'} />
              <Row label="Medications" value={intake.history?.medications} />
              <Row label="Medical history" value={intake.history?.medicalHistory} />
              <Row label="Family history" value={intake.history?.familyHistory} />
            </dl>
          </div>
        ) : (
          <div className="mt-4"><EmptyState title="Intake not completed">Send the client their private link below. They fill in the form and give consent before the first session.</EmptyState></div>
        )}
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="consent-h">
        <h2 id="consent-h" className="font-display text-xl font-bold text-pine-900">Consent record</h2>
        {consents.length === 0 ? <p className="mt-3 text-sm text-slate-soft">No consent recorded yet.</p> : (
          <ul className="mt-3 divide-y divide-mist-100 text-sm">
            {consents.map((c) => (
              <li key={c.id} className="py-3"><strong className="text-pine-900">Consent to treatment and privacy (v{c.version})</strong> - agreed {fmtDateTime(c.acceptedAt, tz)}<span className="block text-xs text-slate-soft">Recorded from IP {c.ipAddress || 'unknown'}. Records cannot be edited or deleted.</span></li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="manage-h">
        <h2 id="manage-h" className="font-display text-xl font-bold text-pine-900">Manage</h2>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="min-w-[220px] flex-1 text-sm font-medium text-pine-900">Tags
            <input value={tagText} onChange={(e) => setTagText(e.target.value)} className="mt-1.5 w-full rounded-lg border border-mist-200 px-3 py-2.5 text-sm" placeholder="anxiety, couples" />
          </label>
          <Button variant="secondary" onClick={() => patch({ tags: splitList(tagText) }, 'Tags saved')}>Save tags</Button>
        </div>
        <div className="mt-6 border-t border-mist-100 pt-5">
          <p className="text-sm text-slate-soft">Need to resend the intake link? Creating a new one makes the old one stop working.</p>
          <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" onClick={() => regenerate(false)}>Create new intake link</Button><Button variant="secondary" onClick={() => regenerate(true)}>Create and email it to the client</Button></div>
          {newLink && <div className="mt-4"><CopyField label="New intake link (shown once)" value={newLink} /></div>}
        </div>
      </section>
    </div>
  );
}

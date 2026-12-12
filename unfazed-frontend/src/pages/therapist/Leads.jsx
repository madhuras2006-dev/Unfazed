import { useCallback, useEffect, useState } from 'react';
import api from '../../api/axiosInstance.js';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import Modal from '../../components/common/Modal.jsx';
import CopyField from '../../components/common/CopyField.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useEntitlements } from '../../context/EntitlementContext.jsx';
import { fmtDate } from '../../utils/time.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function Leads() {
  const { therapist } = useAuth();
  const { refresh } = useEntitlements();
  const [leads, setLeads] = useState(null);
  const [error, setError] = useState('');
  const [converted, setConverted] = useState(null);

  const load = useCallback(() => api.get('/leads').then((r) => setLeads(r.data.leads)).catch((e) => setError(e.userMessage)), []);
  useEffect(() => { load(); }, [load]);

  const setStatus = async (id, status) => { try { await api.patch(`/leads/${id}`, { status }); load(); } catch (e) { setError(e.userMessage); } };
  const convert = async (lead) => {
    try { const r = await api.post(`/leads/${lead._id}/convert`); setConverted({ name: lead.name, link: `${window.location.origin}/${therapist.slug}/intake/${r.data.intakeToken}` }); load(); refresh(); } catch (e) { setError(e.userMessage); }
  };

  if (!leads) return error ? <Alert type="error">{error}</Alert> : <PageLoader />;
  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-pine-900">Enquiries</h1>
      <p className="mt-1 text-slate-soft">People who got in touch through your page or were matched to you by Unfazed.</p>
      <div className="mt-4"><Alert type="error">{error}</Alert></div>
      {leads.length === 0 ? <div className="mt-6"><EmptyState title="No enquiries yet">They appear here when someone uses the contact form on your page.</EmptyState></div> : (
        <ul className="mt-6 space-y-3">
          {leads.map((l) => (
            <li key={l._id} className="rounded-2xl border border-mist-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-semibold text-pine-900">{l.name} <span className="font-normal text-slate-soft">- {l.email}{l.phone ? `, ${l.phone}` : ''}</span></p>
                  <p className="text-xs text-slate-soft">{fmtDate(l.createdAt, tz)} - {l.source === 'platform' ? 'Matched by Unfazed' : 'From your page'}{l.concern ? ` - ${l.concern}` : ''}{l.language ? ` - ${l.language}` : ''}</p></div>
                <span className="rounded-full bg-mist-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-pine-800">{l.status}</span>
              </div>
              {l.message && <p className="mt-3 whitespace-pre-line text-sm text-slate-soft">{l.message}</p>}
              {l.status !== 'converted' && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => convert(l)}>Add as client</Button>
                  {l.status === 'new' && <Button size="sm" variant="secondary" onClick={() => setStatus(l._id, 'contacted')}>Mark contacted</Button>}
                  {l.status !== 'closed' && <Button size="sm" variant="ghost" onClick={() => setStatus(l._id, 'closed')}>Close</Button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Modal open={Boolean(converted)} onClose={() => setConverted(null)} title="Client added" footer={<Button onClick={() => setConverted(null)}>Done</Button>}>
        {converted && <div className="space-y-3"><p className="text-sm text-slate-soft">{converted.name} is now a client. Send them this private intake link (shown once).</p><CopyField label="Intake link" value={converted.link} /></div>}
      </Modal>
    </div>
  );
}

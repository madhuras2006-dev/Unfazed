import { useCallback, useEffect, useState } from 'react';
import { addDays, endOfMonth, startOfMonth, startOfWeek, endOfWeek } from 'date-fns';
import api from '../../api/axiosInstance.js';
import Calendar from '../../components/scheduling/Calendar.jsx';
import AvailabilityEditor from '../../components/scheduling/AvailabilityEditor.jsx';
import Modal from '../../components/common/Modal.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { fmtDateTime } from '../../utils/time.js';
import { Link } from 'react-router-dom';

const TABS = [['calendar', 'Calendar'], ['availability', 'Availability'], ['waitlist', 'Waitlist']];
const STATUS_LABEL = { confirmed: 'Confirmed', completed: 'Completed', no_show: 'No-show', cancelled: 'Cancelled', pending_payment: 'Awaiting payment' };

function rangeFor(date, view) {
  if (view === 'month') return { from: startOfWeek(startOfMonth(date), { weekStartsOn: 1 }), to: addDays(endOfWeek(endOfMonth(date), { weekStartsOn: 1 }), 1) };
  if (view === 'week') return { from: startOfWeek(date, { weekStartsOn: 1 }), to: addDays(endOfWeek(date, { weekStartsOn: 1 }), 1) };
  return { from: date, to: addDays(date, 1) };
}

function CalendarTab() {
  const [view, setView] = useState('week');
  const [date, setDate] = useState(new Date());
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [acting, setActing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const { from, to } = rangeFor(date, view);
    try {
      const r = await api.get('/scheduling/sessions', { params: { from: from.toISOString(), to: to.toISOString() } });
      setSessions(r.data.sessions);
      setError('');
    } catch (e) { setError(e.userMessage); } finally { setLoading(false); }
  }, [date, view]);
  useEffect(() => { load(); }, [load]);

  const act = async (status) => {
    setActing(true);
    try {
      const r = await api.patch(`/scheduling/sessions/${selected.id}`, { status });
      if (r.data.refundSuggested) setNotice('This session was already paid for. Open Billing > Payments if you want to refund it.');
      setSelected(null); setConfirmCancel(false);
      await load();
    } catch (e) { setError(e.userMessage); setSelected(null); setConfirmCancel(false); } finally { setActing(false); }
  };

  const started = selected && new Date(selected.startAt) <= new Date();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="space-y-4">
      <Alert type="error">{error}</Alert>
      <Alert type="info">{notice}</Alert>
      {loading ? <PageLoader /> : (
        <>
          {sessions.length === 0 && <Alert type="info">No sessions in this period. Once clients book, they appear here instantly.</Alert>}
          <Calendar sessions={sessions} view={view} date={date} onView={setView} onNavigate={setDate} onSelectSession={(s) => { setSelected(s); setConfirmCancel(false); }} />
        </>
      )}
      <div className="flex flex-wrap gap-4 text-xs text-slate-soft" aria-label="Legend">
        {[['#1f5a50', 'Confirmed'], ['#e29f26', 'Awaiting payment'], ['#6b7f78', 'Completed'], ['#b3412f', 'No-show'], ['#9db0aa', 'Cancelled']].map(([c, l]) => (
          <span key={l} className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: c }} />{l}</span>
        ))}
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.client?.name || 'Session'}
        footer={['confirmed', 'pending_payment'].includes(selected?.status) && (
          confirmCancel ? (
            <>
              <span className="mr-auto self-center text-sm text-danger">Cancel this session and free the slot?</span>
              <Button variant="secondary" onClick={() => setConfirmCancel(false)}>Keep it</Button>
              <Button variant="danger" loading={acting} onClick={() => act('cancelled')}>Yes, cancel</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" className="text-danger" onClick={() => setConfirmCancel(true)}>Cancel session</Button>
              {selected.status === 'confirmed' && <><Button variant="secondary" disabled={!started} loading={acting} onClick={() => act('no_show')}>Mark no-show</Button>
              <Button disabled={!started} loading={acting} onClick={() => act('completed')}>Mark completed</Button></>}
            </>
          )
        )}>
        {selected && (
          <dl className="space-y-3 text-sm">
            <div><dt className="text-slate-soft">Session</dt><dd className="font-medium text-pine-900">{selected.service.name} ({selected.service.durationMinutes} min)</dd></div>
            <div><dt className="text-slate-soft">When (your device time)</dt><dd className="font-medium text-pine-900">{fmtDateTime(selected.startAt, tz)}</dd></div>
            <div><dt className="text-slate-soft">Status</dt><dd className="font-medium text-pine-900">{STATUS_LABEL[selected.status]}{selected.paymentStatus === 'paid' ? ' - paid' : ''}</dd></div>
            {selected.client && <div><dt className="text-slate-soft">Client</dt><dd><Link className="font-medium text-pine-900 underline" to={`/dashboard/clients/${selected.client.id}`}>{selected.client.name}</Link> - {selected.client.email}</dd></div>}
            {selected.status === 'confirmed' && !started && <p className="text-xs text-slate-soft">Completed and no-show can be set once the session has started.</p>}
          </dl>
        )}
      </Modal>
    </div>
  );
}

function WaitlistTab() {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const load = () => api.get('/scheduling/waitlist').then((r) => setEntries(r.data.entries)).catch((e) => setError(e.userMessage));
  useEffect(() => { load(); }, []);
  const remove = async (id) => { try { await api.delete(`/scheduling/waitlist/${id}`); load(); } catch (e) { setError(e.userMessage); } };

  if (!entries) return error ? <Alert type="error">{error}</Alert> : <PageLoader />;
  if (entries.length === 0) return <EmptyState title="Nobody is waiting">When your calendar is full, clients can join a waitlist from your page. If you cancel a session, waiting clients are notified.</EmptyState>;
  return (
    <div className="space-y-3">
      <Alert type="error">{error}</Alert>
      <ul className="divide-y divide-mist-100 rounded-2xl border border-mist-200 bg-white">
        {entries.map((e) => (
          <li key={e._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div>
              <p className="font-semibold text-pine-900">{e.name} <span className="font-normal text-slate-soft">- {e.email}</span></p>
              <p className="text-sm text-slate-soft">{e.serviceName} - {e.status === 'notified' ? 'notified when a slot opened' : 'waiting'}{e.note ? ` - "${e.note}"` : ''}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => remove(e._id)}>Remove</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Schedule() {
  const [tab, setTab] = useState('calendar');
  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-pine-900">Schedule</h1>
      <p className="mt-1 text-slate-soft">Your sessions, your hours, and anyone waiting for a time.</p>
      <div role="tablist" aria-label="Schedule sections" className="mt-6 flex gap-1 border-b border-mist-200">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === id ? 'border-pine-900 text-pine-900' : 'border-transparent text-slate-soft hover:text-pine-900'}`}>{label}</button>
        ))}
      </div>
      <div className="mt-6" role="tabpanel">
        {tab === 'calendar' && <CalendarTab />}
        {tab === 'availability' && <AvailabilityEditor />}
        {tab === 'waitlist' && <WaitlistTab />}
      </div>
    </div>
  );
}

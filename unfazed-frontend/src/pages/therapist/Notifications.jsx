import { useEffect, useState } from 'react';
import api from '../../api/axiosInstance.js';
import Alert from '../../components/common/Alert.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { fmtDateTime } from '../../utils/time.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const EVENT = { 'booking.confirmed': 'Booking confirmed', 'reminder.24h': '24-hour reminder', 'followup.post_session': 'Post-session follow-up', 'session.cancelled': 'Session cancelled', 'payment.captured': 'Payment received', 'package.purchased': 'Package purchased', 'waitlist.slot_opened': 'Waitlist: slot opened', 'client.portal_link_issued': 'Private link sent', 'lead.received': 'New enquiry', 'lead.confirmation': 'Enquiry confirmation', 'chat.message': 'New chat message', 'entitlement.limit_reached': 'Plan limit reached' };
const STATUS = { scheduled: ['Scheduled', 'bg-marigold-300/50 text-pine-900'], sent: ['Sent', 'bg-success-soft text-pine-800'], logged: ['Logged', 'bg-mist-200 text-pine-800'], queued: ['Queued', 'bg-mist-200 text-slate-soft'], failed: ['Failed', 'bg-danger-soft text-danger'], cancelled: ['Cancelled', 'bg-mist-200 text-slate-soft'], skipped: ['Skipped', 'bg-mist-200 text-slate-soft'], processing: ['Sending', 'bg-mist-200 text-slate-soft'] };

export default function Notifications() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api.get('/notifications', { params: { status: status || undefined } }).then((r) => setData(r.data)).catch((e) => setError(e.userMessage)); }, [status]);

  if (!data) return error ? <Alert type="error">{error}</Alert> : <PageLoader />;
  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-pine-900">Notifications</h1>
      <p className="mt-1 max-w-2xl text-slate-soft">Everything Unfazed sends on your behalf: booking confirmations, 24-hour reminders, follow-ups and receipts. <strong className="text-pine-900">Email</strong> is sent when email settings are configured, otherwise it is logged. <strong className="text-pine-900">WhatsApp</strong> messages are logged only; sending them needs WhatsApp Business approval.</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm">
          <option value="">All</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}{data.counts[k] ? ` (${data.counts[k]})` : ''}</option>)}
        </select>
      </div>
      {data.notifications.length === 0 ? <div className="mt-6"><EmptyState title="Nothing here yet">Messages appear when clients book, pay or get reminders.</EmptyState></div> : (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-mist-200 bg-white">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-mist-200 bg-mist-50 text-left text-slate-soft"><tr>{['What', 'To', 'Channel', 'When', 'Status'].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-mist-100">
              {data.notifications.map((n) => (
                <tr key={n.id}>
                  <td className="px-4 py-3"><span className="font-semibold text-pine-900">{EVENT[n.event] || n.event}</span><span className="block max-w-sm truncate text-xs text-slate-soft" title={n.body}>{n.subject}</span></td>
                  <td className="px-4 py-3 text-slate-soft">{n.clientName || n.recipientRole}<span className="block text-xs">{n.to}</span></td>
                  <td className="px-4 py-3 capitalize text-slate-soft">{n.channel}</td>
                  <td className="px-4 py-3 text-slate-soft">{fmtDateTime(n.status === 'scheduled' ? n.sendAt : n.sentAt || n.createdAt, tz)}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[n.status]?.[1]}`}>{STATUS[n.status]?.[0] || n.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

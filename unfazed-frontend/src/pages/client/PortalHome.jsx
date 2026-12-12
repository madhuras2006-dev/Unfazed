import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import Logo from '../../components/common/Logo.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import NoteViewer from '../../components/notes/NoteViewer.jsx';
import ChatWindow from '../../components/chat/ChatWindow.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { formatPrice, portalInvoiceUrl } from '../../utils/format.js';
import { browserTz, fmtDate, fmtDateTime } from '../../utils/time.js';

/** The client's private home: /:slug/portal/:token */
export default function PortalHome() {
  const { slug, token } = useParams();
  const [portal, setPortal] = useState(null);
  const [notes, setNotes] = useState([]);
  const [payments, setPayments] = useState([]);
  const [offers, setOffers] = useState([]);
  const [error, setError] = useState('');
  const tz = browserTz();
  const fetchHistory = () => api.get(`/portal/${token}/messages`).then((r) => r.data.messages);

  useEffect(() => {
    Promise.all([api.get(`/portal/${token}`), api.get(`/portal/${token}/notes`), api.get(`/portal/${token}/payments`), api.get(`/portal/${token}/packages`)])
      .then(([p, n, pay, o]) => { setPortal(p.data); setNotes(n.data.notes); setPayments(pay.data.payments); setOffers(o.data.packages); })
      .catch((e) => setError(e.response?.status === 404 ? 'This private link is not valid any more. Please ask your therapist for a new one.' : e.userMessage));
  }, [token]);

  if (error) return <div className="mx-auto max-w-xl px-4 py-16"><Alert type="error">{error}</Alert></div>;
  if (!portal) return <PageLoader />;
  const { client, therapist, upcomingSessions, packages } = portal;

  return (
    <div className="min-h-screen bg-mist-50">
      <header className="border-b border-mist-200 bg-white"><div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4"><Link to="/"><Logo /></Link><Link to={`/${slug}`} className="text-sm font-medium text-pine-900 underline">{therapist.name}</Link></div></header>
      <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><h1 className="font-display text-3xl font-bold text-pine-900">Hello, {client.name.split(' ')[0]}</h1><p className="mt-1 text-slate-soft">Your private page with {therapist.name}. Please keep this link to yourself.</p></div>
          <Button to={`/${slug}/book?t=${token}`} variant="accent">Book a session</Button>
        </div>

        {!client.intakeCompleted && (
          <div className="rounded-2xl border border-marigold-400 bg-marigold-300/30 p-5">
            <p className="font-semibold text-pine-900">Your intake form is not complete yet</p>
            <p className="mt-1 text-sm text-slate-soft">Please complete it, with your consent, before your first session.</p>
            <Button to={`/${slug}/intake/${token}`} className="mt-3">Complete intake form</Button>
          </div>
        )}

        <section aria-labelledby="up" className="rounded-2xl border border-mist-200 bg-white p-6">
          <h2 id="up" className="font-display text-xl font-bold text-pine-900">Upcoming sessions</h2>
          {upcomingSessions.length === 0 ? <p className="mt-3 text-sm text-slate-soft">Nothing booked yet.</p> : (
            <ul className="mt-3 divide-y divide-mist-100">{upcomingSessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><strong className="text-pine-900">{fmtDateTime(s.startAt, tz)}</strong><span className="text-slate-soft">{s.service.name} ({s.service.durationMinutes} min)</span></li>))}</ul>
          )}
        </section>

        <section aria-labelledby="pk" className="rounded-2xl border border-mist-200 bg-white p-6">
          <h2 id="pk" className="font-display text-xl font-bold text-pine-900">Session packages</h2>
          {packages.length > 0 ? (
            <ul className="mt-3 space-y-3">{packages.map((p) => (
              <li key={p.id} className="rounded-xl bg-mist-100 p-4 text-sm"><p className="font-semibold text-pine-900">{p.name}</p>
                <p className="text-slate-soft"><strong className="text-pine-900">{p.sessionsRemaining}</strong> of {p.sessionsTotal} sessions left - expires {fmtDate(p.expiresAt, tz)}</p></li>))}</ul>
          ) : <p className="mt-3 text-sm text-slate-soft">You have no active package.</p>}
          {offers.length > 0 && (
            <div className="mt-5 border-t border-mist-100 pt-4">
              <p className="text-sm font-semibold text-pine-900">Save with a package</p>
              <ul className="mt-2 space-y-2">{offers.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{o.name}: {o.sessionCount} sessions, {formatPrice(o.perSessionPricePaise)} each ({formatPrice(o.totalPricePaise)})</span>
                  <Button size="sm" variant="secondary" to={`/${slug}/packages/${o.id}?t=${token}`}>Buy</Button></li>))}</ul>
            </div>
          )}
        </section>

        <ChatWindow role="client" token={token} fetchHistory={fetchHistory} title={`Message ${therapist.name}`} />

        <section aria-labelledby="nt" className="rounded-2xl border border-mist-200 bg-white p-6">
          <h2 id="nt" className="font-display text-xl font-bold text-pine-900">Notes from {therapist.name}</h2>
          <p className="mt-1 text-xs text-slate-soft">Only notes your therapist chose to share appear here.</p>
          {notes.length === 0 ? <p className="mt-3 text-sm text-slate-soft">No shared notes yet.</p> : (
            <ul className="mt-4 space-y-5">{notes.map((n) => (
              <li key={n.id} className="rounded-xl border border-mist-200 p-4"><div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-display font-bold text-pine-900">{n.title || 'Note'}</h3><span className="text-xs text-slate-soft">{fmtDate(n.updatedAt, tz)}</span></div><div className="mt-2"><NoteViewer html={n.contentHtml} /></div></li>))}</ul>
          )}
        </section>

        <section aria-labelledby="pay" className="rounded-2xl border border-mist-200 bg-white p-6">
          <h2 id="pay" className="font-display text-xl font-bold text-pine-900">Payments and invoices</h2>
          {payments.length === 0 ? <p className="mt-3 text-sm text-slate-soft">No payments yet.</p> : (
            <ul className="mt-3 divide-y divide-mist-100">{payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span><strong className="text-pine-900">{p.description}</strong><span className="block text-xs text-slate-soft">{fmtDate(p.paidAt, tz)} - {p.invoiceNumber}{p.status === 'refunded' ? ' - refunded' : ''}</span></span>
                <span className="flex items-center gap-3"><span className="font-semibold text-pine-900">{formatPrice(p.amountPaise)}</span>
                  <a href={portalInvoiceUrl(token, p.id)} target="_blank" rel="noreferrer" className="rounded-lg border border-mist-200 px-3 py-1.5 text-xs font-semibold text-pine-900 hover:bg-mist-100">Invoice</a></span></li>))}</ul>
          )}
        </section>
      </main>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import { fmtDateTime } from '../../utils/time.js';
import { formatPrice } from '../../utils/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import { brandedLink, shareLink } from '../../utils/format.js';

function CopyRow({ label, value, hint }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  };
  return (
    <div className="py-4">
      <p className="text-sm font-medium text-pine-900">{label}</p>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-lg border border-mist-200 bg-mist-50 px-3 py-2 text-sm" />
        <Button variant="secondary" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>
      {hint && <p className="mt-1.5 text-xs text-slate-soft">{hint}</p>}
    </div>
  );
}

export default function Dashboard() {
  const { therapist } = useAuth();
  const [upcoming, setUpcoming] = useState(null);
  const [money, setMoney] = useState(null);
  useEffect(() => {
    api.get('/scheduling/sessions', { params: { status: 'confirmed', from: new Date().toISOString() } })
      .then((r) => setUpcoming(r.data.sessions.slice(0, 5))).catch(() => setUpcoming([]));
  }, []);
  useEffect(() => { api.get('/payments/summary').then((r) => setMoney(r.data)).catch(() => setMoney(null)); }, []);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const checklist = [
    { done: Boolean(therapist.title && therapist.tagline), label: 'Add your title and a one-line introduction' },
    { done: therapist.bio.length >= 50, label: 'Write your About section' },
    { done: therapist.specializations.length > 0 && therapist.languages.length > 0, label: 'List your specializations and languages' },
    { done: therapist.services.length > 0, label: 'Add at least one session type with a fee' },
  ];
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-pine-900">Hello, {therapist.name.replace(/^dr\.?\s+/i, '').split(' ')[0]}</h1>
        <p className="mt-1 text-slate-soft">Here is the state of your practice page.</p>
      </div>

      {money && (
        <section aria-label="Payments this month" className="grid gap-4 sm:grid-cols-3">
          {[['Collected this month', formatPrice(money.thisMonth.grossPaise)], ['You receive', formatPrice(money.thisMonth.netPaise)], ['Awaiting payment', money.pendingCount]].map(([label, value]) => (
            <Link key={label} to="/dashboard/billing" className="rounded-2xl border border-mist-200 bg-white p-5 hover:border-moss-500"><p className="text-sm text-slate-soft">{label}</p><p className="mt-1 font-display text-2xl font-bold text-pine-900">{value}</p></Link>
          ))}
          {money.needsAttentionCount > 0 && <Link to="/dashboard/billing" className="sm:col-span-3"><Alert type="error">{money.needsAttentionCount} payment{money.needsAttentionCount === 1 ? '' : 's'} need your attention. Open Billing.</Alert></Link>}
        </section>
      )}

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="upcoming-heading">
        <div className="flex items-baseline justify-between">
          <h2 id="upcoming-heading" className="font-display text-xl font-bold text-pine-900">Upcoming sessions</h2>
          <Link to="/dashboard/schedule" className="text-sm font-semibold text-pine-900 underline">Open schedule</Link>
        </div>
        {upcoming === null ? <p className="mt-3 text-sm text-slate-soft">Loading...</p> : upcoming.length === 0 ? (
          <p className="mt-3 text-sm text-slate-soft">Nothing booked yet. Set your <Link to="/dashboard/schedule" className="font-semibold underline">availability</Link> so clients can book.</p>
        ) : (
          <ul className="mt-3 divide-y divide-mist-100">
            {upcoming.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <Link to={`/dashboard/clients/${s.client?.id}`} className="font-semibold text-pine-900 hover:underline">{s.client?.name}</Link>
                <span className="text-slate-soft">{s.service.name} - {fmtDateTime(s.startAt, tz)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="link-heading">
        <h2 id="link-heading" className="font-display text-xl font-bold text-pine-900">Your branded link</h2>
        <div className="divide-y divide-mist-100">
          <CopyRow label="Page for clients" value={brandedLink(therapist.slug)} hint="Share this on Instagram, WhatsApp or your email signature." />
          <CopyRow label="Link with rich preview" value={shareLink(therapist.slug)} hint="Use this when posting on social apps so the preview shows your name and introduction." />
        </div>
        <div className="mt-2 flex gap-2">
          <a href={`/${therapist.slug}`} target="_blank" rel="noreferrer" className="inline-flex rounded-lg bg-pine-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-pine-700">View your page</a>
          <Button to="/dashboard/profile" variant="secondary">Edit profile</Button>
        </div>
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6" aria-labelledby="checklist-heading">
        <div className="flex items-baseline justify-between">
          <h2 id="checklist-heading" className="font-display text-xl font-bold text-pine-900">Get your page ready</h2>
          <span className="text-sm text-slate-soft">{doneCount} of {checklist.length} done</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-mist-100" role="progressbar" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={checklist.length}>
          <div className="h-full bg-moss-500 transition-all" style={{ width: `${(doneCount / checklist.length) * 100}%` }} />
        </div>
        <ul className="mt-4 space-y-2">
          {checklist.map((c) => (
            <li key={c.label} className="flex items-center gap-3 text-sm">
              <span aria-hidden="true" className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${c.done ? 'bg-moss-500 text-white' : 'border border-mist-400'}`}>{c.done ? '✓' : ''}</span>
              <span className={c.done ? 'text-slate-soft line-through' : 'text-ink'}>{c.label}</span>
              <span className="sr-only">{c.done ? '(done)' : '(to do)'}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

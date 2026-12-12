import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import CheckoutForm from '../../components/payments/CheckoutForm.jsx';
import InvoiceView from '../../components/payments/InvoiceView.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import Logo from '../../components/common/Logo.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { browserTz, fmtDateTime } from '../../utils/time.js';

/** Payment step after booking a session or buying a package: /:slug/pay/:paymentId?rt=... */
export default function Payment() {
  const { slug, paymentId } = useParams();
  const [params] = useSearchParams();
  const rt = params.get('rt') || '';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const tz = browserTz();
  const intakeToken = sessionStorage.getItem(`unfazed_portal_${paymentId}`);

  const load = useCallback(() => api.get(`/payments/public/${paymentId}`, { params: { rt } })
    .then((r) => setData(r.data)).catch((e) => setError(e.response?.status === 404 ? 'We could not find this payment. Please check your link.' : e.userMessage)), [paymentId, rt]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const shell = (children) => (
    <div className="min-h-screen bg-mist-50">
      <header className="border-b border-mist-200 bg-white"><div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4"><Link to="/"><Logo /></Link>{data && <Link to={`/${slug}`} className="text-sm font-medium text-pine-900 underline">{data.therapist.name}</Link>}</div></header>
      <main className="mx-auto max-w-2xl px-4 py-10">{children}</main>
    </div>
  );

  if (error) return shell(<Alert type="error">{error}</Alert>);
  if (!data) return <PageLoader />;
  const { payment, session, checkout } = data;
  const heldUntil = session?.holdExpiresAt ? new Date(session.holdExpiresAt).getTime() : null;
  const remaining = heldUntil ? Math.max(0, Math.floor((heldUntil - now) / 1000)) : null;
  const released = payment.status !== 'paid' && (session?.status === 'cancelled' || (remaining === 0 && session?.status === 'pending_payment'));

  if (payment.status === 'paid' || payment.status === 'refunded') {
    return shell(
      <div className="rounded-2xl border border-mist-200 bg-white p-8 text-center">
        <div aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-moss-500 text-2xl text-white">✓</div>
        <h1 className="mt-4 font-display text-3xl font-bold text-pine-900">{payment.purpose === 'package' ? 'Your package is ready' : 'You are booked in'}</h1>
        {session && <p className="mt-2 font-display text-xl font-bold text-pine-900">{fmtDateTime(session.startAt, session.clientTimezone || tz)}</p>}
        <p className="mt-1 text-sm text-slate-soft">with {data.therapist.name}</p>
        <div className="mt-6"><InvoiceView payment={payment} receiptToken={rt} timezone={tz} /></div>
        <div className="mt-6 rounded-xl bg-mist-100 p-5 text-left">
          {intakeToken ? (
            <>
              <p className="font-semibold text-pine-900">Your private client page</p>
              <p className="mt-1 text-sm text-slate-soft">Complete your intake form, see your sessions and invoices, and read notes your therapist shares with you. Bookmark this link.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button to={`/${slug}/intake/${intakeToken}`}>Complete intake form</Button>
                <Button to={`/${slug}/portal/${intakeToken}`} variant="secondary">Open my client page</Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-soft">Your invoice is saved above. Your therapist can send you your private client page link at any time.</p>
          )}
        </div>
      </div>
    );
  }

  if (released || !checkout) {
    return shell(
      <div className="rounded-2xl border border-mist-200 bg-white p-8 text-center">
        <h1 className="font-display text-2xl font-bold text-pine-900">This time was released</h1>
        <p className="mt-2 text-slate-soft">The payment window ran out, so the time slot was given back. Nothing has been charged.</p>
        <Button to={`/${slug}/book`} className="mt-6">Choose a new time</Button>
      </div>
    );
  }

  const mm = remaining != null ? `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}` : null;
  return shell(
    <div className="rounded-2xl border border-mist-200 bg-white p-8">
      <h1 className="font-display text-3xl font-bold text-pine-900">Complete your payment</h1>
      {session && <p className="mt-2 text-slate-soft">{fmtDateTime(session.startAt, session.clientTimezone || tz)} with {data.therapist.name}</p>}
      {mm && <p className="mt-3 inline-block rounded-full bg-marigold-300/50 px-3 py-1 text-sm font-semibold text-pine-900" role="timer" aria-live="off">Your time is held for {mm}</p>}
      <div className="mt-6">
        <CheckoutForm checkout={checkout} onPaid={() => load()} />
      </div>
    </div>
  );
}

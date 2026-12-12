import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import api from '../../api/axiosInstance.js';
import SlotPicker from '../../components/scheduling/SlotPicker.jsx';
import Button from '../../components/common/Button.jsx';
import Field from '../../components/common/Field.jsx';
import Alert from '../../components/common/Alert.jsx';
import Logo from '../../components/common/Logo.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { browserTz, fmtDateTime, fmtTime, timezoneList } from '../../utils/time.js';
import { formatPrice } from '../../utils/format.js';

function Waitlist({ slug, serviceId }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const onSubmit = async (v) => {
    setError('');
    try { const r = await api.post(`/scheduling/public/${slug}/waitlist`, { ...v, serviceId }); setDone(r.data.message); } catch (e) { setError(e.userMessage); }
  };
  if (done) return <Alert type="success">{done}</Alert>;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-3 rounded-xl border border-mist-200 bg-mist-50 p-4" noValidate>
      <p className="text-sm font-semibold text-pine-900">Join the waitlist</p>
      <Alert type="error">{error}</Alert>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your name" error={errors.name?.message} {...register('name', { required: 'Enter your name' })} />
        <Field label="Email" type="email" error={errors.email?.message} {...register('email', { required: 'Enter your email', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
      </div>
      <Button type="submit" loading={isSubmitting} size="sm">Notify me when a time opens</Button>
    </form>
  );
}

export default function BookingPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const portalToken = params.get('t'); // the client's private link, when they arrive from their client page
  const [portal, setPortal] = useState(null);
  const [useCredit, setUseCredit] = useState(true);
  const [therapist, setTherapist] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [serviceId, setServiceId] = useState(params.get('service') || '');
  const [tz, setTz] = useState(browserTz());
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [chosen, setChosen] = useState(null);
  const [bookError, setBookError] = useState('');
  const [result, setResult] = useState(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  useEffect(() => {
    api.get(`/therapists/slug/${slug}`)
      .then((r) => { setTherapist(r.data.therapist); setServiceId((cur) => cur || r.data.therapist.services[0]?.id || ''); })
      .catch((e) => setLoadError(e.response?.status === 404 ? 'We could not find this therapist.' : e.userMessage));
  }, [slug]);

  useEffect(() => {
    if (!portalToken) return;
    api.get(`/portal/${portalToken}`)
      .then((r) => { setPortal(r.data); setUseCredit(r.data.packages.length > 0); })
      .catch(() => setLoadError('This private link is not valid. Ask your therapist for a new one, or book without it.'));
  }, [portalToken]);

  const loadSlots = useCallback(async () => {
    if (!serviceId) return;
    setSlotsLoading(true);
    try {
      const r = await api.get(`/scheduling/public/${slug}/slots`, { params: { serviceId } });
      setSlots(r.data.slots);
    } catch (e) { setBookError(e.userMessage); } finally { setSlotsLoading(false); }
  }, [slug, serviceId]);
  useEffect(() => { setChosen(null); loadSlots(); }, [loadSlots]);

  const service = useMemo(() => therapist?.services.find((s) => s.id === serviceId), [therapist, serviceId]);
  const zones = useMemo(() => timezoneList(), []);
  const credit = portal?.packages?.[0] || null;
  const dueNowPaise = useCredit && credit ? 0 : service ? Math.round((service.pricePaise * (therapist?.advanceBps ?? 10000)) / 10000) : 0;

  const onSubmit = async (v) => {
    setBookError('');
    try {
      const body = portalToken
        ? { serviceId, startAt: chosen.startAt, portalToken, usePackage: Boolean(useCredit && credit) }
        : { serviceId, startAt: chosen.startAt, client: { name: v.name, email: v.email, phone: v.phone, timezone: tz } };
      const r = await api.post(`/scheduling/public/${slug}/book`, body);
      if (r.data.payment.required) {
        const token = portalToken || r.data.intakeToken;
        if (token) sessionStorage.setItem(`unfazed_portal_${r.data.payment.paymentId}`, token);
        navigate(`/${slug}/pay/${r.data.payment.paymentId}?rt=${encodeURIComponent(r.data.payment.receiptToken)}`);
        return;
      }
      setResult(r.data);
    } catch (e) {
      setBookError(e.userMessage);
      if (e.response?.status === 409) { setChosen(null); loadSlots(); } // someone else took it: refresh the list
    }
  };

  const shell = (children) => (
    <div className="min-h-screen bg-mist-50">
      <header className="border-b border-mist-200 bg-white"><div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4"><Link to="/"><Logo /></Link>{therapist && <Link to={portalToken ? `/${slug}/portal/${portalToken}` : `/${slug}`} className="text-sm font-medium text-pine-900 underline">{portalToken ? 'Back to my page' : `Back to ${therapist.name}`}</Link>}</div></header>
      <main className="mx-auto max-w-4xl px-4 py-10">{children}</main>
    </div>
  );

  if (loadError) return shell(<Alert type="error">{loadError}</Alert>);
  if (!therapist) return <PageLoader />;

  if (result) {
    return shell(
      <div className="mx-auto max-w-xl rounded-2xl border border-mist-200 bg-white p-8 text-center">
        <div aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-moss-500 text-2xl text-white">✓</div>
        <h1 className="mt-4 font-display text-3xl font-bold text-pine-900">You are booked in</h1>
        <p className="mt-2 text-slate-soft">{result.session.service.name} with {result.therapist.name}</p>
        <p className="mt-4 font-display text-xl font-bold text-pine-900">{fmtDateTime(result.session.startAt, tz)}</p>
        <p className="text-sm text-slate-soft">{tz.replace('_', ' ')}</p>
        <div className="mt-8 rounded-xl bg-mist-100 p-5 text-left">
          {result.usedPackage && <p className="mb-3 text-sm text-pine-900">Paid with your package: <strong>{result.usedPackage.sessionsRemaining}</strong> session{result.usedPackage.sessionsRemaining === 1 ? '' : 's'} left.</p>}
          {portalToken ? (
            <Button to={`/${slug}/portal/${portalToken}`}>Open my client page</Button>
          ) : result.intakeToken ? (
            <>
              <p className="font-semibold text-pine-900">One more step before your first session</p>
              <p className="mt-1 text-sm text-slate-soft">Please complete a short form about you and give your consent. It takes about five minutes.</p>
              <Button to={`/${slug}/intake/${result.intakeToken}`} className="mt-4">Complete intake form</Button>
              <p className="mt-3 text-xs text-slate-soft">Save this page's link. It is private to you.</p>
            </>
          ) : (
            <p className="text-sm text-slate-soft">You have booked with this therapist before, so your private link has been sent to your email.</p>
          )}
        </div>
      </div>
    );
  }

  if (therapist.services.length === 0) return shell(<Alert type="info">This therapist has not set up bookable sessions yet.</Alert>);

  return shell(
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-pine-900">Book a session with {therapist.name}</h1>
        <p className="mt-1 text-slate-soft">Your booking is confirmed as soon as any payment due is complete.</p>
      </div>

      <section aria-labelledby="svc" className="rounded-2xl border border-mist-200 bg-white p-6">
        <h2 id="svc" className="font-display text-xl font-bold text-pine-900">1. Choose a session</h2>
        <div role="radiogroup" aria-labelledby="svc" className="mt-4 grid gap-3 sm:grid-cols-2">
          {therapist.services.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={s.id === serviceId} onClick={() => setServiceId(s.id)}
              className={`rounded-xl border p-4 text-left transition-colors ${s.id === serviceId ? 'border-pine-900 bg-mist-100' : 'border-mist-200 hover:border-moss-500'}`}>
              <span className="block font-semibold text-pine-900">{s.name}</span>
              <span className="mt-1 block text-sm text-slate-soft">{s.durationMinutes} minutes - {formatPrice(s.pricePaise)}</span>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="when" className="rounded-2xl border border-mist-200 bg-white p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="when" className="font-display text-xl font-bold text-pine-900">2. Pick a time</h2>
          <label className="text-sm font-medium text-pine-900">Your timezone
            <select value={tz} onChange={(e) => setTz(e.target.value)} className="ml-2 rounded-lg border border-mist-200 bg-white px-2 py-1.5 text-sm">
              {zones.map((z) => <option key={z}>{z}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-5">
          {slotsLoading ? <PageLoader label="Finding open times..." /> : slots.length === 0 ? (
            <div>
              <Alert type="info">No open times right now.</Alert>
              <Waitlist slug={slug} serviceId={serviceId} />
            </div>
          ) : (
            <SlotPicker slots={slots} timezone={tz} value={chosen?.startAt} onChange={setChosen} />
          )}
        </div>
      </section>

      {chosen && (
        <section aria-labelledby="you" className="rounded-2xl border border-mist-200 bg-white p-6">
          <h2 id="you" className="font-display text-xl font-bold text-pine-900">3. Your details</h2>
          <p className="mt-1 text-sm text-slate-soft">{service?.name} on <strong className="text-pine-900">{fmtDateTime(chosen.startAt, tz)}</strong> ({fmtTime(chosen.endAt, tz)} finish)</p>
          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
            <Alert type="error">{bookError}</Alert>
            {portalToken && !portal ? <PageLoader /> : portal ? (
              <>
                <p className="text-sm text-slate-soft">Booking as <strong className="text-pine-900">{portal.client.name}</strong> ({portal.client.email})</p>
                {credit && (
                  <label className="flex items-start gap-3 rounded-xl bg-mist-100 p-4 text-sm text-pine-900">
                    <input type="checkbox" className="mt-0.5 h-4 w-4" checked={useCredit} onChange={(e) => setUseCredit(e.target.checked)} />
                    <span>Use one session from my package <strong>{credit.name}</strong> ({credit.sessionsRemaining} left)</span>
                  </label>
                )}
              </>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" autoComplete="name" error={errors.name?.message} {...register('name', { required: 'Enter your name', minLength: { value: 2, message: 'Name is too short' } })} />
                <Field label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email', { required: 'Enter your email', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
                <Field label="Phone (optional)" type="tel" autoComplete="tel" {...register('phone')} />
              </div>
            )}
            <p className="text-sm text-slate-soft">
              {dueNowPaise > 0
                ? <>Due now to confirm: <strong className="text-pine-900">{formatPrice(dueNowPaise)}</strong>{dueNowPaise < (service?.pricePaise || 0) && ` (advance on ${formatPrice(service.pricePaise)})`}</>
                : 'Nothing to pay now.'}
            </p>
            <Button type="submit" size="lg" loading={isSubmitting}>{dueNowPaise > 0 ? 'Continue to payment' : 'Confirm booking'}</Button>
          </form>
        </section>
      )}
      {!chosen && bookError && <Alert type="error">{bookError}</Alert>}
    </div>
  );
}

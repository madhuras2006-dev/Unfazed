import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import api from '../../api/axiosInstance.js';
import Button from '../../components/common/Button.jsx';
import Field from '../../components/common/Field.jsx';
import Alert from '../../components/common/Alert.jsx';
import Logo from '../../components/common/Logo.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { browserTz } from '../../utils/time.js';
import { formatPrice } from '../../utils/format.js';

/** Buy a session package: /:slug/packages/:packageId (optionally with ?t=<private link token>) */
export default function BuyPackage() {
  const { slug, packageId } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t');
  const navigate = useNavigate();
  const [pkg, setPkg] = useState(null);
  const [therapist, setTherapist] = useState(null);
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  useEffect(() => {
    Promise.all([api.get(`/payments/public/${slug}/packages`), api.get(`/therapists/slug/${slug}`)])
      .then(([p, t]) => { setPkg(p.data.packages.find((x) => x.id === packageId) || false); setTherapist(t.data.therapist); })
      .catch((e) => setError(e.userMessage));
  }, [slug, packageId]);

  const buy = async (v) => {
    setError('');
    try {
      const body = token ? { portalToken: token } : { client: { name: v.name, email: v.email, phone: v.phone, timezone: browserTz() } };
      const r = await api.post(`/payments/public/${slug}/packages/${packageId}/purchase`, body);
      const portal = token || r.data.portalToken;
      if (portal) sessionStorage.setItem(`unfazed_portal_${r.data.payment.paymentId}`, portal);
      navigate(`/${slug}/pay/${r.data.payment.paymentId}?rt=${encodeURIComponent(r.data.payment.receiptToken)}`);
    } catch (e) { setError(e.response?.data?.details?.[0]?.message || e.userMessage); }
  };

  if (error && !pkg) return <div className="mx-auto max-w-xl px-4 py-16"><Alert type="error">{error}</Alert></div>;
  if (pkg === null) return <PageLoader />;
  if (pkg === false) return <div className="mx-auto max-w-xl px-4 py-16"><Alert type="info">This package is not available any more.</Alert><Button to={`/${slug}`} className="mt-4">Back</Button></div>;

  return (
    <div className="min-h-screen bg-mist-50">
      <header className="border-b border-mist-200 bg-white"><div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4"><Link to="/"><Logo /></Link><Link to={token ? `/${slug}/portal/${token}` : `/${slug}`} className="text-sm font-medium text-pine-900 underline">Back</Link></div></header>
      <main className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-2xl border border-mist-200 bg-white p-8">
          <p className="text-sm text-slate-soft">Session package with {therapist.name}</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-pine-900">{pkg.name}</h1>
          {pkg.description && <p className="mt-2 text-slate-soft">{pkg.description}</p>}
          <dl className="mt-6 grid grid-cols-3 gap-4 rounded-xl bg-mist-100 p-4 text-center">
            <div><dt className="text-xs text-slate-soft">Sessions</dt><dd className="font-display text-xl font-bold text-pine-900">{pkg.sessionCount}</dd></div>
            <div><dt className="text-xs text-slate-soft">Per session</dt><dd className="font-display text-xl font-bold text-pine-900">{formatPrice(pkg.perSessionPricePaise)}</dd></div>
            <div><dt className="text-xs text-slate-soft">Valid for</dt><dd className="font-display text-xl font-bold text-pine-900">{pkg.validityDays} days</dd></div>
          </dl>
          <p className="mt-4 text-center text-sm text-slate-soft">Total <strong className="font-display text-xl text-pine-900">{formatPrice(pkg.totalPricePaise)}</strong>. The validity period starts when payment is complete.</p>
          <form onSubmit={handleSubmit(buy)} className="mt-6 space-y-4" noValidate>
            <Alert type="error">{error}</Alert>
            {!token && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" error={errors.name?.message} {...register('name', { required: 'Enter your name' })} />
                <Field label="Email" type="email" error={errors.email?.message} {...register('email', { required: 'Enter your email', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
              </div>
            )}
            <Button type="submit" size="lg" loading={isSubmitting}>Continue to payment</Button>
          </form>
        </div>
      </main>
    </div>
  );
}

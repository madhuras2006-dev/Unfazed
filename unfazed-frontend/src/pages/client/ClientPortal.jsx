import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import Hero from '../../components/profile/Hero.jsx';
import About from '../../components/profile/About.jsx';
import ServiceCard from '../../components/profile/ServiceCard.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import Button from '../../components/common/Button.jsx';
import { setPageMeta } from '../../utils/seo.js';
import { formatPrice } from '../../utils/format.js';
import ContactForm from '../../components/profile/ContactForm.jsx';

/** The therapist's public, branded page at /:slug */
export default function ClientPortal() {
  const { slug } = useParams();
  const [therapist, setTherapist] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | notfound | error
  const [packages, setPackages] = useState([]);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    api
      .get(`/therapists/slug/${slug}`)
      .then((res) => {
        if (cancelled) return;
        setTherapist(res.data.therapist);
        setStatus('ready');
      })
      .catch((err) => !cancelled && setStatus(err.response?.status === 404 ? 'notfound' : 'error'));
    return () => { cancelled = true; };
  }, [slug]);

  useEffect(() => {
    api.get(`/payments/public/${slug}/packages`).then((r) => setPackages(r.data.packages)).catch(() => setPackages([]));
  }, [slug]);

  useEffect(() => {
    if (!therapist) return;
    setPageMeta({
      title: `${therapist.name}${therapist.title ? ` - ${therapist.title}` : ''} | Unfazed`,
      description: therapist.tagline || therapist.bio.slice(0, 160),
      image: therapist.photoUrl,
      url: window.location.href,
    });
  }, [therapist]);

  if (status === 'loading') return <PageLoader label="Loading page..." />;

  if (status !== 'ready') {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
        <h1 className="font-display text-3xl font-bold text-pine-900">
          {status === 'notfound' ? 'We could not find this page' : 'This page did not load'}
        </h1>
        <p className="mt-3 text-slate-soft">
          {status === 'notfound' ? 'Check the link you were given, or ask your therapist to resend it.' : 'Please check your connection and try again.'}
        </p>
        <Button to="/" className="mt-6">Go to Unfazed</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-mist-50">
      <Hero therapist={therapist} />
      <main className="mx-auto max-w-5xl space-y-16 px-4 py-14 sm:px-6">
        <About therapist={therapist} />
        <section aria-labelledby="services-heading">
          <h2 id="services-heading" className="font-display text-2xl font-bold text-pine-900">Sessions</h2>
          {therapist.services.length ? (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {therapist.services.map((s) => <ServiceCard key={s.id} service={s} slug={therapist.slug} />)}
            </div>
          ) : (
            <p className="mt-4 text-slate-soft">Sessions will be listed here soon.</p>
          )}
        </section>
        {packages.length > 0 && (
          <section aria-labelledby="packages-heading">
            <h2 id="packages-heading" className="font-display text-2xl font-bold text-pine-900">Session packages</h2>
            <p className="mt-1 text-sm text-slate-soft">Pay once for several sessions.</p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {packages.map((p) => (
                <article key={p.id} className="flex flex-col justify-between rounded-2xl border border-mist-200 bg-white p-5">
                  <div><h3 className="font-display text-lg font-bold text-pine-900">{p.name}</h3><p className="mt-2 text-sm text-slate-soft">{p.sessionCount} sessions at {formatPrice(p.perSessionPricePaise)} each, valid {p.validityDays} days</p></div>
                  <div className="mt-5 flex items-baseline justify-between border-t border-mist-100 pt-4"><span className="font-display text-xl font-bold text-pine-900">{formatPrice(p.totalPricePaise)}</span><Button to={`/${therapist.slug}/packages/${p.id}`} size="sm" variant="secondary">Buy</Button></div>
                </article>
              ))}
            </div>
          </section>
        )}
        <section aria-labelledby="contact-heading" className="max-w-2xl">
          <h2 id="contact-heading" className="font-display text-2xl font-bold text-pine-900">Get in touch</h2>
          <p className="mt-1 text-sm text-slate-soft">Have a question before booking? Send a message.</p>
          <div className="mt-5"><ContactForm slug={therapist.slug} name={therapist.name} /></div>
        </section>
      </main>
      <footer className="border-t border-mist-200 py-8 text-center text-sm text-slate-soft">
        Practice page powered by <Link to="/" className="font-semibold text-pine-900 underline">Unfazed</Link>
      </footer>
    </div>
  );
}

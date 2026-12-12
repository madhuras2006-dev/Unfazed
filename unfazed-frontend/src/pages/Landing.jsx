import { useEffect, useState } from 'react';
import api from '../api/axiosInstance.js';
import FindTherapist from '../components/profile/FindTherapist.jsx';
import { describePlan, formatPrice } from '../utils/format.js';
import Navbar from '../components/common/Navbar.jsx';
import Button from '../components/common/Button.jsx';
import Logo from '../components/common/Logo.jsx';
import { setPageMeta } from '../utils/seo.js';

const features = [
  ['A page that is yours', 'Your photo, your story, your session types and fees, at one link you can put in your Instagram bio.'],
  ['Booking without back-and-forth', 'Clients pick a time in their own timezone. No double bookings, no WhatsApp ping-pong.'],
  ['Intake and consent, done early', 'Clients fill in their details and sign consent before the first session, with a record you can audit.'],
  ['Notes that stay private', 'Write private clinical notes and notes you choose to share. Clients can never see the private ones.'],
  ['Payments and packages', 'Collect advance payments through Razorpay and sell 3, 6 or 12 session packages with GST-style invoices.'],
  ['See how your practice is doing', 'Revenue, active clients and no-show rate, without opening a spreadsheet.'],
];

export default function Landing() {
  const [tiers, setTiers] = useState([]);
  useEffect(() => { api.get('/subscription/tiers').then((r) => setTiers(r.data.tiers)).catch(() => setTiers([])); }, []);
  useEffect(() => {
    setPageMeta({ title: 'Unfazed - one link for your therapy practice', description: 'Scheduling, intake, payments and notes for therapists in India.', url: window.location.href });
  }, []);

  return (
    <div className="min-h-screen">
      <Navbar />
      <section className="bg-pine-900 text-white">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:py-24">
          <div>
            <h1 className="font-display text-4xl font-bold leading-[1.1] sm:text-6xl">Run your whole practice from one link.</h1>
            <p className="mt-6 max-w-xl text-lg text-moss-300">
              Unfazed gives therapists in India a branded page for booking, intake, payments and notes, so you can spend your energy on clients, not admin.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button to="/register" variant="accent" size="lg">Create your free link</Button>
              <Button to="/dr-meera-iyer" variant="secondary" size="lg">See a sample page</Button>
            </div>
          </div>
          <div className="self-center" aria-hidden="true">
            <div className="rounded-2xl bg-pine-950 p-6 shadow-2xl ring-1 ring-pine-700">
              <p className="text-xs text-moss-300">Your link</p>
              <p className="mt-2 break-all font-display text-2xl font-bold text-marigold-400 sm:text-3xl">unfazed.in/dr-meera-iyer</p>
              <div className="mt-6 space-y-3 border-t border-pine-700 pt-5">
                {['Introductory call - 30 min', 'Individual session - 60 min'].map((s) => (
                  <div key={s} className="flex items-center justify-between rounded-lg bg-pine-800 px-4 py-3 text-sm">
                    <span>{s}</span><span className="text-moss-300">Book</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6" aria-labelledby="features-heading">
        <h2 id="features-heading" className="max-w-xl font-display text-3xl font-bold text-pine-900">Everything a private practice needs, in one place</h2>
        <dl className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-2">
          {features.map(([title, text]) => (
            <div key={title} className="border-t border-mist-200 pt-5">
              <dt className="font-display text-lg font-bold text-pine-900">{title}</dt>
              <dd className="mt-2 text-slate-soft">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      {tiers.length > 0 && (
        <section className="bg-mist-100 py-16" aria-labelledby="pricing-heading">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 id="pricing-heading" className="font-display text-3xl font-bold text-pine-900">Simple plans</h2>
            <p className="mt-2 text-slate-soft">Start free. Upgrade when your practice grows.</p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {tiers.map((t) => (
                <article key={t.key} className="flex flex-col rounded-2xl border border-mist-200 bg-white p-6">
                  <h3 className="font-display text-xl font-bold text-pine-900">{t.displayName}</h3>
                  <p className="mt-3 font-display text-3xl font-bold text-pine-900">{t.monthlyPricePaise === 0 ? 'Free' : formatPrice(t.monthlyPricePaise)}{t.monthlyPricePaise > 0 && <span className="text-base font-normal text-slate-soft"> / month</span>}</p>
                  <ul className="mt-4 space-y-2 text-sm">{describePlan(t).map((l) => <li key={l} className="flex gap-2"><span aria-hidden="true" className="text-moss-500">✓</span>{l}</li>)}</ul>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="bg-pine-900 py-16" aria-labelledby="find-heading">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2">
          <div><h2 id="find-heading" className="font-display text-3xl font-bold text-white">Looking for a therapist?</h2><p className="mt-3 max-w-md text-moss-300">Tell us what you need and we will match you with a therapist on Unfazed who fits.</p></div>
          <FindTherapist />
        </div>
      </section>

      <footer className="bg-pine-950 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <Logo light />
          <p className="text-sm text-moss-300">Built for therapists in India.</p>
        </div>
      </footer>
    </div>
  );
}

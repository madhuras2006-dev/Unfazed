import { useCallback, useEffect, useState } from 'react';
import api from '../../api/axiosInstance.js';
import { useEntitlements } from '../../context/EntitlementContext.jsx';
import CheckoutForm from '../../components/payments/CheckoutForm.jsx';
import Modal from '../../components/common/Modal.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { describePlan, formatPrice } from '../../utils/format.js';
import { fmtDate } from '../../utils/time.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function Subscription() {
  const { refresh } = useEntitlements();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [checkout, setCheckout] = useState(null);

  const load = useCallback(() => api.get('/subscription').then((r) => setData(r.data)).catch((e) => setError(e.userMessage)), []);
  useEffect(() => { load(); }, [load]);

  const change = async (tier) => {
    setBusy(tier.key); setError(''); setNotice('');
    try {
      const r = await api.post('/subscription/change', { tierKey: tier.key });
      if (r.data.changed) { setNotice(`You are now on the ${r.data.plan.displayName} plan.`); await Promise.all([load(), refresh()]); } else setCheckout({ ...r.data.checkout, tier });
    } catch (e) { setError(e.userMessage); } finally { setBusy(''); }
  };
  const paid = async () => {
    const name = checkout.tier.displayName;
    setCheckout(null); setNotice(`Payment received. You are now on the ${name} plan.`);
    await Promise.all([load(), refresh()]);
  };

  if (!data) return error ? <Alert type="error">{error}</Alert> : <PageLoader />;
  const current = data.tiers.find((t) => t.key === data.currentKey);
  const clients = data.features.activeClients;

  return (
    <div className="space-y-6">
      <div><h1 className="font-display text-3xl font-bold text-pine-900">Your plan</h1>
        <p className="mt-1 text-slate-soft">You are on the <strong className="text-pine-900">{data.plan.displayName}</strong> plan{data.plan.renewsAt ? `, renewing ${fmtDate(data.plan.renewsAt, tz)}` : ''}.
          {clients.limit !== null && <> You use {clients.used} of {clients.limit} active clients.</>}</p></div>
      <Alert type="error">{error}</Alert><Alert type="success">{notice}</Alert>

      <div className="grid gap-4 lg:grid-cols-3">
        {data.tiers.map((t) => {
          const isCurrent = t.key === data.currentKey;
          const up = t.monthlyPricePaise > current.monthlyPricePaise;
          return (
            <article key={t.key} aria-current={isCurrent} className={`flex flex-col rounded-2xl border p-6 ${isCurrent ? 'border-pine-900 bg-mist-100' : 'border-mist-200 bg-white'}`}>
              <h2 className="font-display text-xl font-bold text-pine-900">{t.displayName}</h2>
              <p className="mt-1 text-sm text-slate-soft">{t.description}</p>
              <p className="mt-4 font-display text-3xl font-bold text-pine-900">{t.monthlyPricePaise === 0 ? 'Free' : formatPrice(t.monthlyPricePaise)}{t.monthlyPricePaise > 0 && <span className="text-base font-normal text-slate-soft"> / month</span>}</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-ink">{describePlan(t).map((l) => <li key={l} className="flex gap-2"><span aria-hidden="true" className="text-moss-500">✓</span>{l}</li>)}</ul>
              <div className="mt-6">
                {isCurrent ? <span className="inline-block rounded-lg bg-pine-900 px-4 py-2 text-sm font-semibold text-white">Current plan</span>
                  : <Button variant={up ? 'accent' : 'secondary'} loading={busy === t.key} onClick={() => change(t)}>{up ? `Upgrade to ${t.displayName}` : `Switch to ${t.displayName}`}</Button>}
              </div>
            </article>
          );
        })}
      </div>
      <p className="text-xs text-slate-soft">Moving to a plan that costs the same or less takes effect immediately and keeps all your data. Moving up is paid for here, and takes effect as soon as the payment is confirmed. Your existing clients and notes are never deleted when you change plan.</p>
      {data.payments.length > 0 && (
        <section aria-labelledby="pp"><h2 id="pp" className="font-display text-xl font-bold text-pine-900">Plan payments</h2>
          <ul className="mt-2 divide-y divide-mist-100 rounded-2xl border border-mist-200 bg-white">{data.payments.map((p) => <li key={p.id} className="flex justify-between gap-3 px-5 py-3 text-sm"><span>{p.description} <span className="text-slate-soft">- {fmtDate(p.paidAt, tz)}</span></span><strong className="text-pine-900">{formatPrice(p.amountPaise)}</strong></li>)}</ul></section>
      )}

      <Modal open={Boolean(checkout)} onClose={() => setCheckout(null)} title={`Upgrade to ${checkout?.tier.displayName}`}>
        {checkout && <CheckoutForm checkout={checkout} onPaid={paid} />}
      </Modal>
    </div>
  );
}

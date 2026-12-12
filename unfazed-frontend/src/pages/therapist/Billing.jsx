import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import Field from '../../components/common/Field.jsx';
import Modal from '../../components/common/Modal.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { formatPrice } from '../../utils/format.js';
import { fmtDate } from '../../utils/time.js';
import { openTherapistInvoice } from '../../utils/download.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const TABS = [['payments', 'Payments'], ['packages', 'Packages'], ['settings', 'Billing settings']];
const STATUS = {
  paid: ['Paid', 'bg-success-soft text-pine-800'], created: ['Awaiting payment', 'bg-marigold-300/50 text-pine-900'],
  expired: ['Expired', 'bg-mist-200 text-slate-soft'], refunded: ['Refunded', 'bg-mist-200 text-slate-soft'], failed: ['Failed', 'bg-danger-soft text-danger'],
};
const Pill = ({ status }) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[status]?.[1]}`}>{STATUS[status]?.[0] || status}</span>;
const Stat = ({ label, value, sub }) => (
  <div className="rounded-2xl border border-mist-200 bg-white p-5"><p className="text-sm text-slate-soft">{label}</p><p className="mt-1 font-display text-2xl font-bold text-pine-900">{value}</p>{sub && <p className="mt-0.5 text-xs text-slate-soft">{sub}</p>}</div>
);

function PaymentsTab() {
  const [summary, setSummary] = useState(null);
  const [payments, setPayments] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [refunding, setRefunding] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([api.get('/payments/summary'), api.get('/payments', { params: { status: status || undefined } })]);
      setSummary(s.data); setPayments(p.data.payments); setError('');
    } catch (e) { setError(e.userMessage); }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const refund = async () => {
    setBusy(true);
    try { await api.post(`/payments/${refunding.id}/refund`); setRefunding(null); await load(); } catch (e) { setError(e.userMessage); setRefunding(null); } finally { setBusy(false); }
  };
  const invoice = async (id) => { try { await openTherapistInvoice(id); } catch (e) { setError(e.userMessage || 'Could not open the invoice'); } };

  if (!summary || !payments) return error ? <Alert type="error">{error}</Alert> : <PageLoader />;
  return (
    <div className="space-y-6">
      <Alert type="error">{error}</Alert>
      {summary.needsAttentionCount > 0 && <Alert type="error">{summary.needsAttentionCount} payment{summary.needsAttentionCount === 1 ? '' : 's'} need your attention (shown below). Usually this means a client paid for a time that was no longer available, so a refund is needed.</Alert>}
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="This month (you receive)" value={formatPrice(summary.thisMonth.netPaise)} sub={`${summary.thisMonth.count} payments, ${formatPrice(summary.thisMonth.grossPaise)} collected`} />
        <Stat label="Platform fees this month" value={formatPrice(summary.thisMonth.feesPaise)} />
        <Stat label="All time (you receive)" value={formatPrice(summary.allTime.netPaise)} sub={`${summary.allTime.count} payments`} />
        <Stat label="Awaiting payment" value={summary.pendingCount} sub={summary.refunded.count ? `${summary.refunded.count} refunded` : undefined} />
      </dl>

      <div className="flex items-center gap-3">
        <select aria-label="Filter payments" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm">
          <option value="">All payments</option><option value="paid">Paid</option><option value="created">Awaiting payment</option><option value="refunded">Refunded</option><option value="expired">Expired</option>
        </select>
      </div>

      {payments.length === 0 ? <EmptyState title="No payments yet">Payments appear here when clients book or buy packages through your page.</EmptyState> : (
        <div className="overflow-x-auto rounded-2xl border border-mist-200 bg-white">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-mist-200 bg-mist-50 text-left text-slate-soft"><tr>
              {['Date', 'Client', 'For', 'Amount', 'Fee', 'You receive', 'Status', ''].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-mist-100">
              {payments.map((p) => (
                <tr key={p.id} className={p.requiresAttention ? 'bg-danger-soft/40' : ''}>
                  <td className="px-4 py-3 text-slate-soft">{fmtDate(p.paidAt || p.createdAt, tz)}</td>
                  <td className="px-4 py-3">{p.client ? <Link to={`/dashboard/clients/${p.client.id}`} className="font-semibold text-pine-900 hover:underline">{p.client.name}</Link> : '-'}</td>
                  <td className="px-4 py-3 text-slate-soft">{p.description}{p.requiresAttention && <span className="mt-1 block text-xs font-medium text-danger">{p.attentionReason}</span>}</td>
                  <td className="px-4 py-3 font-medium text-pine-900">{formatPrice(p.amountPaise)}</td>
                  <td className="px-4 py-3 text-slate-soft">{formatPrice(p.platformFeePaise)}</td>
                  <td className="px-4 py-3 text-slate-soft">{formatPrice(p.netAmountPaise)}</td>
                  <td className="px-4 py-3"><Pill status={p.status} /></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {['paid', 'refunded'].includes(p.status) && p.invoiceNumber && <Button size="sm" variant="ghost" onClick={() => invoice(p.id)}>Invoice</Button>}
                    {p.status === 'paid' && <Button size="sm" variant="ghost" className="text-danger" onClick={() => setRefunding(p)}>Refund</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(refunding)} onClose={() => setRefunding(null)} title="Refund this payment?"
        footer={<><Button variant="secondary" onClick={() => setRefunding(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={refund}>Refund {refunding && formatPrice(refunding.amountPaise)}</Button></>}>
        <p className="text-sm text-slate-soft">The full amount goes back to {refunding?.client?.name || 'the client'}. A refund does not cancel the session; cancel it from your schedule if needed. This cannot be undone.</p>
      </Modal>
    </div>
  );
}

function PackagesTab() {
  const [packages, setPackages] = useState(null);
  const [sold, setSold] = useState([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ defaultValues: { sessionCount: 6, validityDays: 90 } });

  const load = useCallback(() => Promise.all([api.get('/payments/packages'), api.get('/payments/packages/sold')])
    .then(([p, s]) => { setPackages(p.data.packages); setSold(s.data.clientPackages); }).catch((e) => setError(e.userMessage)), []);
  useEffect(() => { load(); }, [load]);

  const create = async (v) => {
    setError(''); setMsg('');
    try {
      await api.post('/payments/packages', { name: v.name, description: v.description, sessionCount: Number(v.sessionCount), perSessionPricePaise: Math.round(Number(v.rate) * 100), validityDays: Number(v.validityDays) });
      reset({ sessionCount: 6, validityDays: 90, name: '', rate: '', description: '' }); setMsg('Package created. It is now on your public page.'); load();
    } catch (e) { setError(e.response?.data?.details?.[0]?.message || e.userMessage); }
  };
  const toggle = async (p) => { try { await api.patch(`/payments/packages/${p._id}`, { active: !p.active }); load(); } catch (e) { setError(e.userMessage); } };

  if (!packages) return error ? <Alert type="error">{error}</Alert> : <PageLoader />;
  return (
    <div className="space-y-8">
      <Alert type="error">{error}</Alert><Alert type="success">{msg}</Alert>
      <section className="rounded-2xl border border-mist-200 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-pine-900">Create a package</h2>
        <p className="mt-1 text-sm text-slate-soft">Clients pay once and book sessions against it until it is used up or expires.</p>
        <form onSubmit={handleSubmit(create)} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Package name" placeholder="6-session starter" error={errors.name?.message} {...register('name', { required: 'Give it a name', minLength: { value: 2, message: 'Too short' } })} />
          <label className="block text-sm font-medium text-pine-900">Number of sessions
            <select className="mt-1.5 w-full rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm" {...register('sessionCount')}><option value={3}>3 sessions</option><option value={6}>6 sessions</option><option value={12}>12 sessions</option></select>
          </label>
          <Field label="Price per session (INR)" type="number" min="1" step="1" error={errors.rate?.message} {...register('rate', { required: 'Set the per-session price', min: { value: 1, message: 'Must be at least 1' } })} />
          <Field label="Valid for (days)" type="number" min="7" max="730" error={errors.validityDays?.message} {...register('validityDays', { required: 'Set how long it lasts', min: { value: 7, message: 'At least 7 days' }, max: { value: 730, message: 'At most 730 days' } })} />
          <Field className="sm:col-span-2" label="Description (optional)" {...register('description')} />
          <div className="sm:col-span-2"><Button type="submit" loading={isSubmitting}>Create package</Button></div>
        </form>
      </section>

      <section>
        <h2 className="font-display text-xl font-bold text-pine-900">Your packages</h2>
        {packages.length === 0 ? <div className="mt-3"><EmptyState title="No packages yet">Create one above to offer discounted bundles.</EmptyState></div> : (
          <ul className="mt-3 divide-y divide-mist-100 rounded-2xl border border-mist-200 bg-white">
            {packages.map((p) => (
              <li key={p._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div><p className="font-semibold text-pine-900">{p.name} {!p.active && <span className="ml-2 text-xs font-normal text-slate-soft">(hidden)</span>}</p>
                  <p className="text-sm text-slate-soft">{p.sessionCount} sessions at {formatPrice(p.perSessionPricePaise)} each = {formatPrice(p.totalPricePaise)} - valid {p.validityDays} days</p></div>
                <Button variant="secondary" size="sm" onClick={() => toggle(p)}>{p.active ? 'Hide from clients' : 'Show to clients'}</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="font-display text-xl font-bold text-pine-900">Sold to clients</h2>
        {sold.length === 0 ? <p className="mt-2 text-sm text-slate-soft">No packages sold yet.</p> : (
          <div className="mt-3 overflow-x-auto rounded-2xl border border-mist-200 bg-white">
            <table className="w-full min-w-[600px] text-sm"><thead className="border-b border-mist-200 bg-mist-50 text-left text-slate-soft"><tr>{['Client', 'Package', 'Used', 'Expires', 'Status'].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-mist-100">{sold.map((s) => (
                <tr key={s.id}><td className="px-4 py-3 font-semibold text-pine-900">{s.client?.name}</td><td className="px-4 py-3 text-slate-soft">{s.name}</td>
                  <td className="px-4 py-3 text-slate-soft">{s.sessionsUsed} of {s.sessionsTotal}</td><td className="px-4 py-3 text-slate-soft">{s.expiresAt ? fmtDate(s.expiresAt, tz) : '-'}</td>
                  <td className="px-4 py-3 capitalize text-slate-soft">{s.status}</td></tr>))}</tbody></table>
          </div>
        )}
      </section>
    </div>
  );
}

function SettingsTab() {
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm();
  useEffect(() => {
    api.get('/payments/settings').then((r) => {
      const b = r.data.billing;
      reset({ legalName: b.legalName, gstin: b.gstin, address: b.address, gstRate: b.gstRateBps / 100, advancePercent: b.advanceBps / 100 });
      setLoaded(true);
    }).catch((e) => setError(e.userMessage));
  }, [reset]);

  const save = async (v) => {
    setMsg(''); setError('');
    try {
      await api.put('/payments/settings', { legalName: v.legalName, gstin: v.gstin, address: v.address, gstRateBps: Math.round(Number(v.gstRate) * 100), advanceBps: Math.round(Number(v.advancePercent) * 100) });
      setMsg('Billing settings saved. They apply to new bookings and invoices.');
    } catch (e) { setError(e.response?.data?.details?.[0]?.message || e.userMessage); }
  };
  if (!loaded) return error ? <Alert type="error">{error}</Alert> : <PageLoader />;
  return (
    <form onSubmit={handleSubmit(save)} className="space-y-6" noValidate>
      <Alert type="error">{error}</Alert><Alert type="success">{msg}</Alert>
      <section className="space-y-4 rounded-2xl border border-mist-200 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-pine-900">Advance payment</h2>
        <Field label="Share of the session fee collected when booking (%)" type="number" min="0" max="100" step="1" hint="100 = full payment up front. 0 = clients book now and pay you directly later." error={errors.advancePercent?.message}
          {...register('advancePercent', { min: { value: 0, message: 'Between 0 and 100' }, max: { value: 100, message: 'Between 0 and 100' } })} />
      </section>
      <section className="space-y-4 rounded-2xl border border-mist-200 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-pine-900">Invoice details</h2>
        <p className="text-sm text-slate-soft">If you add a GSTIN, invoices show a GST breakdown (prices are treated as GST-inclusive). Without one, invoices are issued as a bill of supply.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business or legal name" {...register('legalName')} />
          <Field label="GSTIN (optional)" placeholder="29ABCDE1234F1Z5" {...register('gstin')} />
          <Field label="GST rate (%)" type="number" min="0" max="28" step="0.5" {...register('gstRate')} />
        </div>
        <Field as="textarea" rows={3} label="Address on invoices" {...register('address')} />
      </section>
      <Button type="submit" loading={isSubmitting}>Save settings</Button>
    </form>
  );
}

export default function Billing() {
  const [tab, setTab] = useState('payments');
  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-pine-900">Billing</h1>
      <p className="mt-1 text-slate-soft">Payments, session packages and invoice settings.</p>
      <div role="tablist" aria-label="Billing sections" className="mt-6 flex flex-wrap gap-1 border-b border-mist-200">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === id ? 'border-pine-900 text-pine-900' : 'border-transparent text-slate-soft hover:text-pine-900'}`}>{label}</button>
        ))}
      </div>
      <div className="mt-6" role="tabpanel">{tab === 'payments' && <PaymentsTab />}{tab === 'packages' && <PackagesTab />}{tab === 'settings' && <SettingsTab />}</div>
    </div>
  );
}

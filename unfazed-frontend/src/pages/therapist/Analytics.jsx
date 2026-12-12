import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../../api/axiosInstance.js';
import useEntitlement from '../../hooks/useEntitlement.js';
import StatCard from '../../components/analytics/StatCard.jsx';
import RevenueChart from '../../components/analytics/RevenueChart.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { formatPrice } from '../../utils/format.js';

const RANGES = [1, 3, 6, 12, 24];
const pct = (r) => (r === null || r === undefined ? '-' : `${Math.round(r * 100)}%`);
const monthLabel = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

function Panel({ title, children, label }) {
  return (
    <figure className="rounded-2xl border border-mist-200 bg-white p-5">
      <figcaption className="font-display text-lg font-bold text-pine-900">{title}</figcaption>
      <div className="mt-4 h-64" role="img" aria-label={label || title}>{children}</div>
    </figure>
  );
}

export default function Analytics() {
  const history = useEntitlement('analyticsHistory');
  const advancedAccess = useEntitlement('advancedAnalytics');
  const [months, setMonths] = useState(null); // chosen once the plan limit is known
  const [data, setData] = useState(null);
  const [advanced, setAdvanced] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (months === null && !history.loading) setMonths(history.limit === null ? 6 : Math.min(history.limit, 6));
  }, [history.loading, history.limit, months]);

  const load = useCallback(async (m) => {
    setError('');
    try {
      const r = await api.get('/analytics/overview', { params: { months: m } });
      setData(r.data);
      if (advancedAccess.allowed) { const a = await api.get('/analytics/advanced', { params: { months: m } }); setAdvanced(a.data); }
    } catch (e) {
      if (e.response?.data?.code !== 'ENTITLEMENT_REQUIRED') setError(e.userMessage); // the upgrade prompt handles plan limits
      return false;
    }
    return true;
  }, [advancedAccess.allowed]);

  useEffect(() => { if (months !== null) load(months); }, [months, load]);

  const choose = async (m) => {
    const ok = await load(m);
    if (ok) setMonths(m);
  };

  if (months === null || (!data && !error)) return <PageLoader />;
  const locked = (m) => history.limit !== null && m > history.limit;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="font-display text-3xl font-bold text-pine-900">Analytics</h1><p className="mt-1 text-slate-soft">How your practice is doing. Figures are calculated by the database from your real records.</p></div>
        <div role="group" aria-label="Time range" className="flex flex-wrap gap-1 rounded-xl bg-white p-1 ring-1 ring-mist-200">
          {RANGES.map((m) => (
            <button key={m} onClick={() => choose(m)} aria-pressed={m === months} title={locked(m) ? 'Needs a longer history than your plan includes' : undefined}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${m === months ? 'bg-pine-900 text-white' : 'text-pine-900 hover:bg-mist-100'}`}>
              {m === 1 ? '1 month' : `${m} months`}{locked(m) && <span aria-label="locked"> 🔒</span>}
            </button>
          ))}
        </div>
      </div>
      <Alert type="error">{error}</Alert>

      {data && (
        <>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="You received" value={formatPrice(data.revenue.totals.netPaise)} sub={`${data.revenue.totals.count} payments, ${formatPrice(data.revenue.totals.grossPaise)} collected`} />
            <StatCard label="Active clients" value={data.clients.active} sub={`${data.clients.seenInWindow} had sessions in this period`} />
            <StatCard label="No-show rate" value={pct(data.noShow.rate)} sub={`${data.noShow.noShow} of ${data.noShow.completed + data.noShow.noShow} sessions`} tone={data.noShow.rate > 0.15 ? 'warn' : 'default'} />
            <StatCard label="New clients" value={data.clients.newByMonth.reduce((s, x) => s + x.count, 0)} sub="joined in this period" />
          </dl>
          <RevenueChart series={data.revenue.series} />
        </>
      )}

      <section aria-labelledby="adv-h" className="space-y-4">
        <h2 id="adv-h" className="font-display text-2xl font-bold text-pine-900">Advanced analytics</h2>
        {!advancedAccess.allowed ? (
          <div className="rounded-2xl border border-dashed border-mist-400 bg-white p-8 text-center">
            <p className="font-display text-lg font-bold text-pine-900">Revenue by session type, busiest days, no-show trend and client retention</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-soft">These deeper reports are not part of your current plan.</p>
            <Button variant="accent" className="mt-4" onClick={advancedAccess.showUpgrade}>See what is included</Button>
          </div>
        ) : advanced ? (
          <>
            <dl className="grid gap-4 sm:grid-cols-3">
              <StatCard label="Returning clients" value={pct(advanced.retention.rate)} sub={`${advanced.retention.returning} of ${advanced.retention.clientsSeen} clients had 2+ sessions`} />
            </dl>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Revenue by session type" label="Bar chart of revenue by session type">
                {advanced.revenueByService.length === 0 ? <p className="py-16 text-center text-sm text-slate-soft">No paid sessions yet.</p> : (
                  <ResponsiveContainer width="100%" height="100%"><BarChart data={advanced.revenueByService.map((r) => ({ name: r.service, Revenue: Math.round(r.grossPaise / 100) }))} layout="vertical" margin={{ left: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#d8e3df" horizontal={false} /><XAxis type="number" tick={{ fontSize: 12 }} /><YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12 }} /><Tooltip formatter={(v) => formatPrice(v * 100)} /><Bar dataKey="Revenue" fill="#1f5a50" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer>
                )}
              </Panel>
              <Panel title="Sessions by weekday" label="Bar chart of sessions by weekday">
                <ResponsiveContainer width="100%" height="100%"><BarChart data={advanced.sessionsByWeekday}><CartesianGrid strokeDasharray="3 3" stroke="#d8e3df" vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 12 }} /><YAxis allowDecimals={false} tick={{ fontSize: 12 }} width={32} /><Tooltip /><Bar dataKey="count" name="Sessions" fill="#4f8a78" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
              </Panel>
              <div className="lg:col-span-2">
                <Panel title="No-show rate by month" label="Line chart of no-show rate by month">
                  <ResponsiveContainer width="100%" height="100%"><LineChart data={advanced.noShowByMonth.map((m) => ({ month: monthLabel(m.month), rate: m.rate === null ? null : Math.round(m.rate * 100) }))} margin={{ right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#d8e3df" vertical={false} /><XAxis dataKey="month" tick={{ fontSize: 12 }} /><YAxis unit="%" tick={{ fontSize: 12 }} width={44} domain={[0, 100]} /><Tooltip formatter={(v) => `${v}%`} /><Line type="monotone" dataKey="rate" name="No-show rate" stroke="#b3412f" strokeWidth={2} dot connectNulls /></LineChart></ResponsiveContainer>
                </Panel>
              </div>
            </div>
          </>
        ) : <PageLoader />}
      </section>
    </div>
  );
}

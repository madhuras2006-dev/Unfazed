export default function StatCard({ label, value, sub, tone = 'default' }) {
  return (
    <div className="rounded-2xl border border-mist-200 bg-white p-5">
      <dt className="text-sm text-slate-soft">{label}</dt>
      <dd className={`mt-1 font-display text-3xl font-bold ${tone === 'warn' ? 'text-danger' : 'text-pine-900'}`}>{value}</dd>
      {sub && <p className="mt-1 text-xs text-slate-soft">{sub}</p>}
    </div>
  );
}

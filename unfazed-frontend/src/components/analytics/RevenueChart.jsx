import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatPrice } from '../../utils/format.js';

const monthLabel = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const rupees = (paise) => Math.round(paise / 100);

/** Revenue per month. All figures were computed by MongoDB aggregation on the server. */
export default function RevenueChart({ series }) {
  const data = series.map((s) => ({ month: monthLabel(s.month), 'You receive': rupees(s.netPaise), 'Platform fees': rupees(s.feesPaise), count: s.count }));
  const empty = series.every((s) => s.grossPaise === 0);
  return (
    <figure className="rounded-2xl border border-mist-200 bg-white p-5">
      <figcaption className="font-display text-lg font-bold text-pine-900">Revenue by month</figcaption>
      {empty ? <p className="py-16 text-center text-sm text-slate-soft">No payments in this period yet.</p> : (
        <div className="mt-4 h-72" role="img" aria-label="Bar chart of revenue by month">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d8e3df" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `₹${v >= 1000 ? `${v / 1000}k` : v}`} width={56} />
              <Tooltip formatter={(v) => formatPrice(v * 100)} />
              <Legend />
              <Bar dataKey="You receive" stackId="a" fill="#1f5a50" radius={[0, 0, 0, 0]} />
              <Bar dataKey="Platform fees" stackId="a" fill="#f2b84b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}

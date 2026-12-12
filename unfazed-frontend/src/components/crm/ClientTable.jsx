import { Link } from 'react-router-dom';
import { fmtDate } from '../../utils/time.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const StatusBadge = ({ status }) => (
  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status === 'active' ? 'bg-success-soft text-pine-800' : 'bg-mist-200 text-slate-soft'}`}>{status === 'active' ? 'Active' : 'Inactive'}</span>
);
export const Tags = ({ tags }) => (
  <span className="flex flex-wrap gap-1">{tags.map((t) => <span key={t} className="rounded-full bg-mist-100 px-2 py-0.5 text-xs text-pine-800">{t}</span>)}</span>
);

function SortHeader({ id, label, sort, order, onSort }) {
  const active = sort === id;
  return (
    <th scope="col" aria-sort={active ? (order === 'desc' ? 'descending' : 'ascending') : 'none'} className="px-4 py-3 text-left font-semibold">
      <button type="button" onClick={() => onSort(id)} className="inline-flex items-center gap-1 hover:text-pine-900">
        {label}<span aria-hidden="true" className={active ? 'text-marigold-500' : 'text-mist-400'}>{active ? (order === 'desc' ? '↓' : '↑') : '↕'}</span>
      </button>
    </th>
  );
}

export default function ClientTable({ clients, sort, order, onSort }) {
  const h = { sort, order, onSort };
  return (
    <div className="hidden overflow-x-auto rounded-2xl border border-mist-200 bg-white md:block">
      <table className="w-full text-sm">
        <thead className="border-b border-mist-200 bg-mist-50 text-slate-soft">
          <tr>
            <SortHeader id="name" label="Client" {...h} />
            <SortHeader id="lastSession" label="Last session" {...h} />
            <SortHeader id="nextSession" label="Next session" {...h} />
            <SortHeader id="sessions" label="Sessions" {...h} />
            <th scope="col" className="px-4 py-3 text-left font-semibold">Status</th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">Tags</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-mist-100">
          {clients.map((c) => (
            <tr key={c.id} className="hover:bg-mist-50">
              <td className="px-4 py-3">
                <Link to={`/dashboard/clients/${c.id}`} className="font-semibold text-pine-900 hover:underline">{c.name}</Link>
                <div className="text-xs text-slate-soft">{c.email}{!c.intakeCompleted && <span className="ml-2 text-marigold-500">Intake pending</span>}</div>
              </td>
              <td className="px-4 py-3 text-slate-soft">{c.lastSessionAt ? fmtDate(c.lastSessionAt, tz) : '-'}</td>
              <td className="px-4 py-3 text-slate-soft">{c.nextSessionAt ? fmtDate(c.nextSessionAt, tz) : '-'}</td>
              <td className="px-4 py-3 text-slate-soft">{c.sessionCount}</td>
              <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
              <td className="px-4 py-3"><Tags tags={c.tags} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

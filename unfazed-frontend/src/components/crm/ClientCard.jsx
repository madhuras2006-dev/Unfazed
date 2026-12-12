import { Link } from 'react-router-dom';
import { fmtDate } from '../../utils/time.js';
import { StatusBadge, Tags } from './ClientTable.jsx';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function ClientCard({ client: c }) {
  return (
    <Link to={`/dashboard/clients/${c.id}`} className="block rounded-2xl border border-mist-200 bg-white p-4 hover:border-moss-500">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><p className="truncate font-semibold text-pine-900">{c.name}</p><p className="truncate text-xs text-slate-soft">{c.email}</p></div>
        <StatusBadge status={c.status} />
      </div>
      <p className="mt-3 text-sm text-slate-soft">{c.sessionCount} sessions - last: {c.lastSessionAt ? fmtDate(c.lastSessionAt, tz) : 'none'}</p>
      {c.nextSessionAt && <p className="text-sm text-slate-soft">Next: {fmtDate(c.nextSessionAt, tz)}</p>}
      {!c.intakeCompleted && <p className="mt-1 text-xs font-medium text-marigold-500">Intake pending</p>}
      {c.tags.length > 0 && <div className="mt-3"><Tags tags={c.tags} /></div>}
    </Link>
  );
}

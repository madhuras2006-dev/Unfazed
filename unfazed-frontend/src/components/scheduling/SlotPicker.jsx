import { useEffect, useMemo, useState } from 'react';
import { dayKey, fmtTime, tzAbbrev } from '../../utils/time.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthLabel = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shiftMonth = (ym, n) => {
  const d = new Date(`${ym}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};

/**
 * Month calendar + time list. `slots` are ISO strings in UTC; everything shown is converted
 * to `timezone` (the client's timezone).
 */
export default function SlotPicker({ slots, timezone, value, onChange }) {
  const byDay = useMemo(() => {
    const map = new Map();
    slots.forEach((s) => {
      const k = dayKey(s.startAt, timezone);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(s);
    });
    return map;
  }, [slots, timezone]);

  const days = useMemo(() => [...byDay.keys()].sort(), [byDay]);
  const [month, setMonth] = useState(() => (days[0] || dayKey(new Date().toISOString(), timezone)).slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(null);

  // When the slot list or timezone changes, keep the selection valid.
  useEffect(() => {
    if (selectedDay && !byDay.has(selectedDay)) setSelectedDay(null);
  }, [byDay, selectedDay]);
  useEffect(() => {
    if (days.length && !days.some((d) => d.startsWith(month))) setMonth(days[0].slice(0, 7));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.length]);

  const first = new Date(`${month}-01T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  const todayKey = dayKey(new Date().toISOString(), timezone);

  const hasPrev = days.some((d) => d < `${month}-01`);
  const hasNext = days.some((d) => d >= `${shiftMonth(month, 1)}-01`);
  const times = selectedDay ? byDay.get(selectedDay) : [];

  return (
    <div className="grid gap-6 md:grid-cols-[1.1fr_1fr]">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} disabled={!hasPrev} className="rounded-lg px-3 py-1.5 text-sm font-medium text-pine-900 hover:bg-mist-100 disabled:opacity-30" aria-label="Previous month">‹ Prev</button>
          <h3 className="font-display text-lg font-bold text-pine-900" aria-live="polite">{monthLabel(month)}</h3>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={!hasNext} className="rounded-lg px-3 py-1.5 text-sm font-medium text-pine-900 hover:bg-mist-100 disabled:opacity-30" aria-label="Next month">Next ›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate-soft">
          {WEEKDAYS.map((d) => <div key={d} className="py-1">{d}</div>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((k, i) => {
            if (!k) return <div key={`b${i}`} />;
            const available = byDay.has(k);
            const selected = k === selectedDay;
            return (
              <button
                key={k}
                type="button"
                disabled={!available}
                onClick={() => setSelectedDay(k)}
                aria-pressed={selected}
                aria-label={`${k}${available ? `, ${byDay.get(k).length} times available` : ', no times'}`}
                className={`aspect-square rounded-lg text-sm font-medium transition-colors ${
                  selected ? 'bg-pine-900 text-white' : available ? 'bg-mist-100 text-pine-900 hover:bg-moss-300' : 'text-mist-400'
                } ${k === todayKey && !selected ? 'ring-1 ring-marigold-500' : ''}`}
              >
                {Number(k.slice(8))}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="font-display text-lg font-bold text-pine-900">
          {selectedDay ? new Date(`${selectedDay}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : 'Pick a day'}
        </h3>
        {selectedDay ? (
          <>
            <p className="mt-1 text-xs text-slate-soft">Times shown in {timezone.replace('_', ' ')} ({tzAbbrev(times[0].startAt, timezone)})</p>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {times.map((s) => {
                const active = value === s.startAt;
                return (
                  <li key={s.startAt}>
                    <button type="button" onClick={() => onChange(s)} aria-pressed={active}
                      className={`w-full rounded-lg border px-2 py-2 text-sm font-medium transition-colors ${active ? 'border-pine-900 bg-pine-900 text-white' : 'border-mist-200 bg-white text-pine-900 hover:border-moss-500'}`}>
                      {fmtTime(s.startAt, timezone)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-soft">Days with a shaded background have open times.</p>
        )}
      </div>
    </div>
  );
}

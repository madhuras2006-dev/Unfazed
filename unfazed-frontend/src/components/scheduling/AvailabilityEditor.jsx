import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import Button from '../common/Button.jsx';
import Alert from '../common/Alert.jsx';
import { PageLoader } from '../common/Loader.jsx';
import { DAY_NAMES, timezoneList } from '../../utils/time.js';

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const BUFFERS = [0, 5, 10, 15, 20, 30, 45, 60];
const sel = 'rounded-lg border border-mist-200 bg-white px-3 py-2 text-sm';

export default function AvailabilityEditor() {
  const [data, setData] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [ov, setOv] = useState({ date: '', kind: 'blocked_day', startTime: '13:00', endTime: '14:00', note: '' });

  useEffect(() => {
    api.get('/scheduling/availability').then((r) => setData(r.data.availability)).catch((e) => setMsg({ type: 'error', text: e.userMessage }));
  }, []);

  if (!data) return msg.text ? <Alert type="error">{msg.text}</Alert> : <PageLoader />;

  const set = (patch) => { setMsg({ type: '', text: '' }); setData((d) => ({ ...d, ...patch })); };
  const windowsFor = (dow) => data.weeklyTemplate.map((w, index) => ({ ...w, index })).filter((w) => w.dayOfWeek === dow);
  const updateWindow = (index, patch) => set({ weeklyTemplate: data.weeklyTemplate.map((w, i) => (i === index ? { ...w, ...patch } : w)) });
  const addWindow = (dow) => set({ weeklyTemplate: [...data.weeklyTemplate, { dayOfWeek: dow, startTime: '10:00', endTime: '17:00' }] });
  const removeWindow = (index) => set({ weeklyTemplate: data.weeklyTemplate.filter((_, i) => i !== index) });

  const addOverride = () => {
    if (!ov.date) return setMsg({ type: 'error', text: 'Choose a date for the exception' });
    if (ov.kind !== 'blocked_day' && ov.startTime >= ov.endTime) return setMsg({ type: 'error', text: 'The end time must be after the start time' });
    const entry = { date: ov.date, note: ov.note, type: ov.kind === 'open' ? 'open' : 'blocked' };
    if (ov.kind !== 'blocked_day') { entry.startTime = ov.startTime; entry.endTime = ov.endTime; }
    set({ overrides: [...data.overrides, entry].sort((a, b) => a.date.localeCompare(b.date)) });
    setOv({ ...ov, note: '' });
  };

  const save = async () => {
    setSaving(true);
    setMsg({ type: '', text: '' });
    try {
      const payload = {
        timezone: data.timezone,
        weeklyTemplate: data.weeklyTemplate.map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime })),
        overrides: data.overrides.map(({ date, type, startTime, endTime, note }) => ({ date, type, startTime, endTime, note })),
        bufferMinutes: Number(data.bufferMinutes),
        slotStepMinutes: Number(data.slotStepMinutes),
        minNoticeHours: Number(data.minNoticeHours),
        maxAdvanceDays: Number(data.maxAdvanceDays),
      };
      const r = await api.put('/scheduling/availability', payload);
      setData(r.data.availability);
      setMsg({ type: 'success', text: 'Availability saved. Clients can now book these times.' });
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.details?.[0]?.message || err.userMessage });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Alert type={msg.type || 'info'}>{msg.text}</Alert>

      <section className="rounded-2xl border border-mist-200 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-pine-900">Weekly hours</h2>
        <p className="mt-1 text-sm text-slate-soft">Times are in your timezone. Leave a day empty if you do not work.</p>
        <div className="mt-4 divide-y divide-mist-100">
          {ORDER.map((dow) => {
            const ws = windowsFor(dow);
            return (
              <div key={dow} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
                <div className="w-28 pt-2 text-sm font-semibold text-pine-900">{DAY_NAMES[dow]}</div>
                <div className="flex-1 space-y-2">
                  {ws.length === 0 && <p className="pt-2 text-sm text-slate-soft">Not available</p>}
                  {ws.map((w) => (
                    <div key={w.index} className="flex flex-wrap items-center gap-2">
                      <input type="time" aria-label={`${DAY_NAMES[dow]} start`} value={w.startTime} onChange={(e) => updateWindow(w.index, { startTime: e.target.value })} className={sel} />
                      <span className="text-slate-soft">to</span>
                      <input type="time" aria-label={`${DAY_NAMES[dow]} end`} value={w.endTime} onChange={(e) => updateWindow(w.index, { endTime: e.target.value })} className={sel} />
                      <Button type="button" variant="ghost" size="sm" onClick={() => removeWindow(w.index)}>Remove</Button>
                    </div>
                  ))}
                </div>
                <Button type="button" variant="secondary" size="sm" onClick={() => addWindow(dow)}>Add hours</Button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-pine-900">Booking rules</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-pine-900">Your timezone
            <select className={`${sel} mt-1.5 w-full`} value={data.timezone} onChange={(e) => set({ timezone: e.target.value })}>
              {timezoneList().map((tz) => <option key={tz}>{tz}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-pine-900">Break between sessions
            <select className={`${sel} mt-1.5 w-full`} value={data.bufferMinutes} onChange={(e) => set({ bufferMinutes: e.target.value })}>
              {BUFFERS.map((b) => <option key={b} value={b}>{b === 0 ? 'No break' : `${b} minutes`}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-pine-900">Offer a start time every
            <select className={`${sel} mt-1.5 w-full`} value={data.slotStepMinutes} onChange={(e) => set({ slotStepMinutes: e.target.value })}>
              {[15, 30, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-pine-900">Minimum notice (hours)
            <input type="number" min="0" max="168" className={`${sel} mt-1.5 w-full`} value={data.minNoticeHours} onChange={(e) => set({ minNoticeHours: e.target.value })} />
          </label>
          <label className="block text-sm font-medium text-pine-900">Book up to (days ahead)
            <input type="number" min="1" max="180" className={`${sel} mt-1.5 w-full`} value={data.maxAdvanceDays} onChange={(e) => set({ maxAdvanceDays: e.target.value })} />
          </label>
        </div>
        <p className="mt-4 text-sm text-slate-soft">Session lengths (30, 45, 60 or 90 minutes) are set for each session type in <Link to="/dashboard/profile" className="font-semibold text-pine-900 underline">Profile & link</Link>.</p>
      </section>

      <section className="rounded-2xl border border-mist-200 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-pine-900">One-time changes</h2>
        <p className="mt-1 text-sm text-slate-soft">Block a holiday, block a few hours, or open extra time on one date.</p>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="text-sm font-medium text-pine-900">Date<input type="date" className={`${sel} mt-1.5 block`} value={ov.date} onChange={(e) => setOv({ ...ov, date: e.target.value })} /></label>
          <label className="text-sm font-medium text-pine-900">What
            <select className={`${sel} mt-1.5 block`} value={ov.kind} onChange={(e) => setOv({ ...ov, kind: e.target.value })}>
              <option value="blocked_day">Block the whole day</option>
              <option value="blocked_window">Block some hours</option>
              <option value="open">Add extra hours</option>
            </select>
          </label>
          {ov.kind !== 'blocked_day' && (
            <>
              <label className="text-sm font-medium text-pine-900">From<input type="time" className={`${sel} mt-1.5 block`} value={ov.startTime} onChange={(e) => setOv({ ...ov, startTime: e.target.value })} /></label>
              <label className="text-sm font-medium text-pine-900">To<input type="time" className={`${sel} mt-1.5 block`} value={ov.endTime} onChange={(e) => setOv({ ...ov, endTime: e.target.value })} /></label>
            </>
          )}
          <label className="text-sm font-medium text-pine-900">Note<input className={`${sel} mt-1.5 block`} value={ov.note} maxLength={120} onChange={(e) => setOv({ ...ov, note: e.target.value })} placeholder="Optional" /></label>
          <Button type="button" variant="secondary" onClick={addOverride}>Add</Button>
        </div>
        {data.overrides.length > 0 && (
          <ul className="mt-5 divide-y divide-mist-100 text-sm">
            {data.overrides.map((o, i) => (
              <li key={`${o.date}-${i}`} className="flex items-center justify-between gap-3 py-2.5">
                <span><strong className="text-pine-900">{o.date}</strong> - {o.type === 'open' ? `Extra hours ${o.startTime}-${o.endTime}` : o.startTime ? `Blocked ${o.startTime}-${o.endTime}` : 'Blocked all day'}{o.note ? ` (${o.note})` : ''}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => set({ overrides: data.overrides.filter((_, j) => j !== i) })}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="sticky bottom-0 -mx-4 border-t border-mist-200 bg-mist-50/95 px-4 py-4 backdrop-blur sm:-mx-8 sm:px-8">
        <Button onClick={save} loading={saving}>Save availability</Button>
      </div>
    </div>
  );
}

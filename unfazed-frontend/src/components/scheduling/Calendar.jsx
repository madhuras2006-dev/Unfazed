import { useMemo } from 'react';
import { Calendar as BigCalendar, dateFnsLocalizer } from 'react-big-calendar';
import { format, parse, startOfWeek, getDay } from 'date-fns';
import { enIN } from 'date-fns/locale';
import 'react-big-calendar/lib/css/react-big-calendar.css';

const localizer = dateFnsLocalizer({ format, parse, startOfWeek: (d) => startOfWeek(d, { weekStartsOn: 1 }), getDay, locales: { 'en-IN': enIN } });

const COLORS = { pending_payment: '#e29f26', confirmed: '#1f5a50', completed: '#6b7f78', no_show: '#b3412f', cancelled: '#9db0aa' };

export default function Calendar({ sessions, view, date, onView, onNavigate, onRangeChange, onSelectSession }) {
  const events = useMemo(
    () => sessions.map((s) => ({ id: s.id, title: `${s.client?.name || 'Client'} - ${s.service.name}`, start: new Date(s.startAt), end: new Date(s.endAt), status: s.status, raw: s })),
    [sessions]
  );

  return (
    <div className="h-[70vh] min-h-[480px] rounded-2xl border border-mist-200 bg-white p-3 text-sm">
      <BigCalendar
        localizer={localizer}
        culture="en-IN"
        events={events}
        view={view}
        date={date}
        onView={onView}
        onNavigate={onNavigate}
        onRangeChange={onRangeChange}
        views={['month', 'week', 'day']}
        scrollToTime={new Date(1970, 1, 1, 9)}
        onSelectEvent={(e) => onSelectSession(e.raw)}
        eventPropGetter={(e) => ({
          style: { backgroundColor: COLORS[e.status], border: 'none', borderRadius: 6, textDecoration: e.status === 'cancelled' ? 'line-through' : 'none', opacity: e.status === 'cancelled' ? 0.7 : 1 },
        })}
        popup
      />
    </div>
  );
}

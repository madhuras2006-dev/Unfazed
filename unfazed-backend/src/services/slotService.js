const { fromZonedTime, formatInTimeZone } = require('date-fns-tz');

const MIN = 60 * 1000;

/** "2026-03-09" + n days -> "2026-03-12" (pure calendar arithmetic, no timezone involved). */
function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function dayOfWeek(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`).getUTCDay();
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Pure function: works out every bookable slot, so it is easy to test.
 *  availability : Availability document (or plain object)
 *  durationMinutes : length of the session being booked
 *  from, to     : "YYYY-MM-DD" in the THERAPIST's timezone (inclusive)
 *  sessions     : active sessions that might clash ({startAt, endAt, bufferMinutes})
 *  now          : Date (injectable for tests)
 * Returns [{ startAt: Date, endAt: Date }] sorted by time.
 */
function computeSlots({ availability, durationMinutes, from, to, sessions = [], now = new Date() }) {
  const tz = availability.timezone;
  const buffer = availability.bufferMinutes || 0;
  const step = availability.slotStepMinutes || 30;
  const earliest = now.getTime() + (availability.minNoticeHours || 0) * 60 * MIN;
  const latest = now.getTime() + (availability.maxAdvanceDays || 60) * 24 * 60 * MIN;

  // Occupied time = session plus buffer after it.
  const busy = sessions.map((s) => ({
    start: new Date(s.startAt).getTime(),
    end: new Date(s.endAt).getTime() + (s.bufferMinutes ?? buffer) * MIN,
  }));

  const slots = new Map();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const overrides = (availability.overrides || []).filter((o) => o.date === d);
    const wholeDayBlocked = overrides.some((o) => o.type === 'blocked' && !o.startTime);

    let windows = [];
    if (!wholeDayBlocked) {
      windows = (availability.weeklyTemplate || [])
        .filter((w) => w.dayOfWeek === dayOfWeek(d))
        .map((w) => [w.startTime, w.endTime]);
      overrides.filter((o) => o.type === 'open' && o.startTime && o.endTime).forEach((o) => windows.push([o.startTime, o.endTime]));
    }
    const blockedWindows = overrides
      .filter((o) => o.type === 'blocked' && o.startTime && o.endTime)
      .map((o) => [fromZonedTime(`${d}T${o.startTime}:00`, tz).getTime(), fromZonedTime(`${d}T${o.endTime}:00`, tz).getTime()]);

    windows.forEach(([ws, we]) => {
      const winStart = fromZonedTime(`${d}T${ws}:00`, tz).getTime();
      const winEnd = fromZonedTime(`${d}T${we}:00`, tz).getTime();
      for (let start = winStart; start + durationMinutes * MIN <= winEnd; start += step * MIN) {
        const end = start + durationMinutes * MIN;
        if (start < earliest || start > latest) continue;
        if (blockedWindows.some(([bs, be]) => overlaps(start, end, bs, be))) continue;
        // Slot (with its own buffer) must not touch any busy period.
        if (busy.some((b) => overlaps(start, end + buffer * MIN, b.start, b.end))) continue;
        slots.set(start, { startAt: new Date(start), endAt: new Date(end) });
      }
    });
  }
  return [...slots.values()].sort((a, b) => a.startAt - b.startAt);
}

/** The calendar date (therapist timezone) a moment falls on. */
function localDate(date, tz) {
  return formatInTimeZone(date, tz, 'yyyy-MM-dd');
}

module.exports = { computeSlots, addDays, localDate };

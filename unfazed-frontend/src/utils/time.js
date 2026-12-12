import { formatInTimeZone } from 'date-fns-tz';

const ALIASES = { 'Asia/Calcutta': 'Asia/Kolkata' }; // some browsers use the old name
export const browserTz = () => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  return ALIASES[tz] || tz;
};

export function timezoneList() {
  let list = [];
  try { list = Intl.supportedValuesOf('timeZone'); } catch { /* older browser */ }
  const extra = ['Asia/Kolkata', browserTz()];
  return [...new Set([...extra, ...list.map((z) => ALIASES[z] || z)])];
}

export const fmtTime = (iso, tz) => formatInTimeZone(new Date(iso), tz, 'h:mm a');
export const fmtDate = (iso, tz) => formatInTimeZone(new Date(iso), tz, 'EEE, d MMM yyyy');
export const fmtDateTime = (iso, tz) => formatInTimeZone(new Date(iso), tz, "EEE, d MMM yyyy 'at' h:mm a");
export const dayKey = (iso, tz) => formatInTimeZone(new Date(iso), tz, 'yyyy-MM-dd');
export const tzAbbrev = (iso, tz) => formatInTimeZone(new Date(iso), tz, 'zzz');

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

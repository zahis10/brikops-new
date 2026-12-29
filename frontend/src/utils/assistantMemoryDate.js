// Viola's notebook of the user: WHEN a line was written. Zahi, 29.12: "איך היא יודעת מה זה יום ראשון או מה זה שבוע הבא ?".
// She does not: a line is the user's own words, as he said them. "אנחנו מתחילים טיח בשבוע הבא" says nothing of which week — unless one knows
// when it was written. The server keeps that moment with every line (contractor_ops/assistant_memory.py: "at"), and here it becomes the few words
// that are shown under the line: "נרשם היום", "נרשם אתמול", "נרשם ביום שלישי, 15.12". The day is the day on the user's device.
// Pure functions, no React, no network.

const MINUTE = 60 * 1000, DAY = 24 * 60 * MINUTE;
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
const DAYS = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת'];
export const WRITTEN = { today: 'נרשם היום', yesterday: 'נרשם אתמול', on: (day, date) => `נרשם ב${day}, ${date}` };

// The moment a line was written, as the server gives it ("2026-12-29T13:47:05.123456+00:00") -> its milliseconds, or null when it is not a moment.
// It is read here letter by letter, and not by the browser: browsers do not agree on a moment with six digits after the second.
export function momentOf(at) {
  const m = typeof at === 'string' ? ISO.exec(at) : null;
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map((x) => Number(x || 0));
  if (y < 2000 || h > 23 || mi > 59 || s > 59) return null;
  const day = new Date(Date.UTC(y, mo - 1, d));
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d) return null;   // 30.2, month 13
  const zone = m[7] === 'Z' ? 0 : (m[7][0] === '-' ? -1 : 1) * (Number(m[7].slice(1, 3)) * 60 + Number(m[7].slice(4, 6)));
  return Date.UTC(y, mo - 1, d, h, mi, s) - zone * MINUTE;
}

const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();   // the midnight that opens that day, on this device

// The words under a line: when it was written (`at` = the milliseconds of momentOf), as seen from `now` (a Date: the moment the lines are shown).
//   'נרשם היום' | 'נרשם אתמול' | 'נרשם ביום שלישי, 15.12' | 'נרשם ביום שלישי, 15.12.2026' (another year)   — or null when the line has no moment
export function writtenOn(at, now) {
  if (typeof at !== 'number' || !Number.isFinite(at) || !(now instanceof Date) || Number.isNaN(now.getTime())) return null;
  const then = new Date(at);
  const days = Math.round((dayOf(now) - dayOf(then)) / DAY);
  if (days <= 0) return WRITTEN.today;   // a clock that is a little off never names a day that has not come
  if (days === 1) return WRITTEN.yesterday;
  const date = `${then.getDate()}.${then.getMonth() + 1}`;
  return WRITTEN.on(DAYS[then.getDay()], then.getFullYear() === now.getFullYear() ? date : `${date}.${then.getFullYear()}`);
}

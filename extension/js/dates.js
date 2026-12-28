// Day helpers. A "day" is a local calendar date written as YYYY-MM-DD.
const two = (n) => String(n).padStart(2, '0');

export const dayOf = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** Local midnight (or a given hour) on a day. */
export function dateOf(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(day, count) {
  const date = dateOf(day);
  date.setDate(date.getDate() + count);
  return dayOf(date);
}

export function isRealDay(day) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && dayOf(dateOf(day)) === day;
}

/** Whole days from one day to another, unaffected by daylight saving. */
export function daysBetween(from, to) {
  const utc = (day) => Date.parse(`${day}T00:00:00Z`);
  return Math.round((utc(to) - utc(from)) / 864e5);
}

export const timeText = (ms) =>
  new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });

// Turns Google's iCal text into plain events for a run of days.
import ICAL from '../vendor/ical.min.js';
import { addDays, dateOf } from './dates.js';

const MAX_REPEATS = 50000;
const dayText = (time) => time.toString().slice(0, 10);

export function readEvents(text, firstDay, count) {
  const root = new ICAL.Component(ICAL.parse(text));
  if (root.name !== 'vcalendar') throw new Error('not a calendar');
  ICAL.TimezoneService.reset();
  for (const zone of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(zone);

  const endDay = addDays(firstDay, count); // first day after the window
  const windowStart = dateOf(firstDay).getTime();
  const windowEnd = dateOf(endDay).getTime();
  const found = [];

  const add = (component, start, end) => {
    const title = String(component.getFirstPropertyValue('summary') ?? '').trim() || 'Busy';
    if (start.isDate) {
      const from = dayText(start);
      const to = dayText(end) > from ? dayText(end) : addDays(from, 1); // the end day is not included
      if (from < endDay && to > firstDay) found.push({ title, allDay: true, from, to });
    } else {
      const from = start.toJSDate().getTime();
      const to = Math.max(end.toJSDate().getTime(), from);
      if (from < windowEnd && (to > windowStart || from >= windowStart)) found.push({ title, allDay: false, from, to });
    }
  };
  const key = (time) => (time.isDate ? dayText(time) : time.toUnixTime());
  const cancelled = (component) => component.getFirstPropertyValue('status') === 'CANCELLED';

  const series = new Map();
  for (const component of root.getAllSubcomponents('vevent')) {
    const uid = component.getFirstPropertyValue('uid') ?? Symbol('no uid');
    if (!series.has(uid)) series.set(uid, { masters: [], moved: [] });
    series.get(uid)[component.hasProperty('recurrence-id') ? 'moved' : 'masters'].push(component);
  }

  for (const { masters, moved } of series.values()) {
    try {
      const replaced = new Set(moved.map((c) => key(c.getFirstPropertyValue('recurrence-id'))));
      for (const component of moved) {
        const event = new ICAL.Event(component);
        if (!cancelled(component)) add(component, event.startDate, event.endDate);
      }
      for (const component of masters) {
        if (cancelled(component)) continue;
        const event = new ICAL.Event(component, { exceptions: [] });
        if (!event.isRecurring()) {
          add(component, event.startDate, event.endDate);
          continue;
        }
        const length = event.duration;
        const repeats = event.iterator();
        for (let i = 0; i < MAX_REPEATS; i++) {
          const start = repeats.next();
          if (!start) break;
          if (start.isDate ? dayText(start) >= endDay : start.toJSDate().getTime() >= windowEnd) break;
          if (replaced.has(key(start))) continue;
          const end = start.clone();
          end.addDuration(length);
          add(component, start, end);
        }
      }
    } catch (error) {
      console.warn('Home Base skipped an event it could not read', error);
    }
  }
  return found;
}

/** The events that touch one day, all-day ones first. */
export function eventsOn(events, day) {
  const start = dateOf(day).getTime();
  const end = dateOf(addDays(day, 1)).getTime();
  return events
    .filter((e) => (e.allDay ? e.from <= day && e.to > day : e.from < end && (e.to > start || e.from >= start)))
    .sort((a, b) => b.allDay - a.allDay || (a.allDay ? 0 : a.from - b.from) || a.title.localeCompare(b.title));
}

/** Accepts only Google Calendar's iCal addresses. Returns the tidy address or null. */
export function calendarAddress(input) {
  try {
    const url = new URL(input.trim().replace(/^webcals?:/i, 'https:'));
    if (url.protocol !== 'https:' || url.hostname !== 'calendar.google.com') return null;
    return /^\/calendar\/ical\/.+\.ics$/.test(url.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

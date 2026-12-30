import { addDays, dateOf, dayOf, timeText } from './dates.js';
import { eventsOn } from './calendar.js';
import { $, el } from './dom.js';
import { CALENDARS, load, save } from './store.js';

const DAYS = 7;
const FRESH = 10 * 60 * 1000;
let running = null;

const today = () => dayOf(new Date());

function parse(text, firstDay) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(chrome.runtime.getURL('js/calendar-worker.js'), { type: 'module' });
    const finish = (settle, value) => {
      worker.terminate();
      settle(value);
    };
    worker.onmessage = ({ data }) => (data.error ? finish(reject, new Error(data.error)) : finish(resolve, data.events));
    worker.onerror = () => finish(reject, new Error('worker'));
    worker.postMessage({ text, firstDay, count: DAYS + 1 }); // a spare day, for just after midnight
  });
}

function timeLabel(event, day) {
  if (event.allDay) return 'All day';
  const start = dateOf(day).getTime();
  const end = dateOf(addDays(day, 1)).getTime();
  if (event.from >= start) return timeText(event.from);
  return event.to < end ? `Until ${timeText(event.to)}` : 'All day';
}

async function draw() {
  const calendars = (await load('calendars', CALENDARS)).filter((c) => c.url);
  const cache = await load('events', {});
  const first = today();

  $('#week-connect').hidden = calendars.length > 0;

  const all = calendars.flatMap((c) => (cache[c.id]?.url === c.url ? cache[c.id].events : []).map((e) => ({ ...e, color: c.color, calendar: c.name })));
  const waiting = calendars.some((c) => cache[c.id]?.url !== c.url || cache[c.id].day < addDays(first, -1));
  $('#week-days').replaceChildren(...(calendars.length ? Array.from({ length: DAYS }, (_, i) => {
    const day = addDays(first, i);
    const date = dateOf(day);
    const events = eventsOn(all, day);
    const name = i === 0 ? 'Today' : `${date.toLocaleDateString('en-US', { weekday: 'short' })} ${date.getDate()}`;
    return el('div', { class: i === 0 ? 'day now' : 'day' }, el('h3', {}, name),
      el('ul', {}, ...(events.length ? events.map((e) => {
        const item = el('li', { class: 'ev', title: `${e.title} (${e.calendar})` }, el('b', {}, e.title), el('span', {}, timeLabel(e, day)));
        item.style.setProperty('--c', e.color);
        return item;
      }) : [el('li', { class: 'when' }, waiting ? 'Not loaded yet' : 'Nothing planned')])));
  }) : []));

  const failed = calendars.filter((c) => cache[c.id]?.failed && cache[c.id].url === c.url);
  const note = $('#week-note');
  note.hidden = !failed.length;
  note.textContent = failed.map((c) => {
    if (cache[c.id].failed === 'address') return `${c.name}: Google didn’t accept this link. Copy it again in Settings.`;
    const at = cache[c.id].at;
    return `${c.name}: couldn’t update. ${at ? `Showing events from ${dayOf(new Date(at)) === first ? timeText(at) : new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.` : 'Home Base will keep trying.'}`;
  }).join(' ');
}

const download = (url) => fetch(url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(30000) });

/** Leaving the page cuts a download off, which looks like a lost connection. If the page is still here a moment later, try once more. */
async function downloadTwice(url) {
  try {
    return await download(url);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return download(url);
  }
}

async function fetchAll() {
  const calendars = (await load('calendars', CALENDARS)).filter((c) => c.url);
  const old = await load('events', {});
  const day = today();
  const entries = await Promise.all(calendars.map(async (c) => {
    const before = old[c.id]?.url === c.url ? old[c.id] : { url: c.url, events: [], day: '', at: 0 };
    if (before.day === day && !before.failed && Date.now() - before.at < FRESH) return [c.id, before];
    try {
      const reply = await downloadTwice(c.url);
      if (!reply.ok) return [c.id, { ...before, failed: reply.status < 500 && reply.status !== 429 ? 'address' : 'network' }];
      return [c.id, { url: c.url, events: await parse(await reply.text(), day), day, at: Date.now() }];
    } catch (error) {
      console.info(`${c.name} did not update`, error); // the page says so too
      return [c.id, { ...before, failed: 'network' }];
    }
  }));
  await save('events', Object.fromEntries(entries));
}

export async function refreshWeek() {
  await draw();
  running ??= fetchAll().finally(() => (running = null));
  await running;
  await draw();
}

export function startWeek() {
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.calendars) refreshWeek();
  });
  setInterval(() => document.hidden || refreshWeek(), 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => document.hidden || refreshWeek());
  return refreshWeek();
}

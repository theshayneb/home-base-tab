import { calendarAddress } from './calendar.js';
import { $, el } from './dom.js';
import { chooseFile, connection, reconnect } from './file.js';
import { readSetup, writeSetup } from './setup.js';
import { CALENDARS, load, save } from './store.js';

let calendars = [];

async function drawFile() {
  const { state, handle } = await connection();
  $('#file-name').textContent = handle?.name ?? 'No file chosen yet';
  $('#file-allow').hidden = state !== 'ask';
  $('#file-allow').onclick = async () => {
    await reconnect(handle);
    await save('fileChanged', Date.now());
    drawFile();
  };
  $('#file-choose').textContent = state === 'none' ? 'Choose file' : 'Choose a different file';
}

const store = () => save('calendars', calendars);

function calendarRow(calendar) {
  const set = (key, value) => {
    calendar[key] = value;
    return store();
  };
  const note = el('p', { class: 'note', role: 'status', hidden: true });
  const row = el('div', { class: 'calendar', role: 'group', 'aria-label': calendar.name },
    el('input', { type: 'color', value: calendar.color, 'aria-label': 'Color', onchange: (e) => set('color', e.target.value) }),
    el('input', { class: 'field cal-name', value: calendar.name, 'aria-label': 'Calendar name', onchange: (e) => set('name', e.target.value.trim() || 'Calendar') }),
    el('input', {
      class: 'field link', type: 'password', autocomplete: 'off', value: calendar.url, 'aria-label': 'Private iCal link', placeholder: 'Paste private iCal link',
      onchange: async (e) => {
        const typed = e.target.value.trim();
        const url = typed ? calendarAddress(typed) : '';
        note.hidden = false;
        if (url === null) {
          note.textContent = 'That isn’t a Google iCal link. It should start with https://calendar.google.com/calendar/ical/ and end with .ics';
          return;
        }
        await set('url', url);
        note.textContent = url ? 'Saved.' : 'Link removed.';
      },
    }),
    el('button', {
      type: 'button', class: 'plain', onclick: async () => {
        calendars = calendars.filter((c) => c !== calendar);
        await store();
        drawCalendars();
      },
    }, 'Remove'), note);
  return row;
}

const drawCalendars = () => $('#calendars').replaceChildren(...calendars.map(calendarRow));

$('#file-choose').addEventListener('click', async () => {
  try {
    await chooseFile();
    $('#file-note').hidden = true;
  } catch (error) {
    console.warn(error);
    $('#file-note').hidden = false;
    $('#file-note').textContent = 'Chrome couldn’t open that file. Try choosing it again.';
  }
  drawFile();
});
$('#calendar-add').addEventListener('click', async () => {
  calendars.push({ id: crypto.randomUUID(), name: 'New calendar', color: '#5b7fd1', url: '' });
  await store();
  drawCalendars();
  $('#calendars .calendar:last-child .cal-name').select();
});

// Another computer.
const SETUP = { id: 'setup', startIn: 'documents', types: [{ description: 'Home Base setup', accept: { 'application/json': ['.json'] } }] };
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
let waiting = null; // an opened setup that needs a yes before it replaces what is here

function tell(message) {
  $('#setup-note').textContent = message;
  $('#setup-note').hidden = !message;
}
function ask(setup, message = '') {
  waiting = setup;
  $('#setup-sure p').textContent = message;
  $('#setup-sure').hidden = !setup;
}

async function bringIn(setup) {
  ask(null);
  await chrome.storage.local.set({ links: setup.links, calendars: setup.calendars });
  $(`[data-theme-pick=${setup.theme}]`).click();
  calendars = structuredClone(setup.calendars);
  drawCalendars();
  const { state } = await connection();
  tell(`Done. ${count(setup.links.length, 'link')} and ${count(setup.calendars.length, 'calendar')} are set up here.${state === 'none' ? ' Next, choose your to-do file above.' : ''}`);
}

$('#setup-save').addEventListener('click', async () => {
  ask(null);
  tell('');
  try {
    const handle = await showSaveFilePicker({ ...SETUP, suggestedName: 'Home Base setup.json' });
    const text = writeSetup({ links: await load('links', []), calendars, theme: localStorage.getItem('theme') ?? 'auto' });
    const writer = await handle.createWritable();
    await writer.write(text);
    await writer.close();
    tell(`Saved as ${handle.name}.`);
  } catch (error) {
    if (error.name === 'AbortError') return;
    console.warn(error);
    tell('That didn’t save. Try again, or pick a different folder.');
  }
});
$('#setup-open').addEventListener('click', async () => {
  ask(null);
  tell('');
  let setup;
  try {
    const [handle] = await showOpenFilePicker(SETUP);
    setup = readSetup(await (await handle.getFile()).text());
  } catch (error) {
    if (error.name === 'AbortError') return;
    console.warn(error);
    return tell('That isn’t a Home Base setup file. Look for “Home Base setup.json”.');
  }
  const links = (await load('links', [])).length;
  const linked = calendars.filter((c) => c.url).length;
  if (!links && !linked) return bringIn(setup);
  ask(setup, `This replaces the ${count(links, 'link')} and ${count(linked, 'connected calendar')} on this computer with ${count(setup.links.length, 'link')} and ${count(setup.calendars.length, 'calendar')} from the file.`);
  $('#setup-replace').focus();
});
$('#setup-replace').addEventListener('click', () => waiting && bringIn(waiting));
$('#setup-cancel').addEventListener('click', () => ask(null));

calendars = structuredClone(await load('calendars', CALENDARS));
drawCalendars();
drawFile();

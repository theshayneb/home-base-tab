import { dayOf, dateOf, daysBetween } from './dates.js';
import { $, el } from './dom.js';
import { chooseFile, connection, read, reconnect, update } from './file.js';
import { load, save } from './store.js';
import { addTask, checkOff, parseTasks, sortTasks, uncheck } from './tasks.js';

let handle = null;
let shown = ''; // what is on screen, to skip needless redraws
let showLater = false;
let busy = false;

const today = () => dayOf(new Date());

/** Lines checked off here today, with what is needed to undo each one. */
async function finishedToday() {
  const saved = await load('finished', null);
  return saved?.day === today() ? saved.records : [];
}
const saveFinished = (records) => save('finished', { day: today(), records });

function say(message) {
  $('#todo-note').textContent = message;
  $('#todo-note').hidden = !message;
}

function when(task) {
  if (!task.date) return 'No date';
  const now = today();
  if (task.date === now) return 'Today';
  const date = dateOf(task.date);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const near = daysBetween(now, task.date) > 0 && daysBetween(now, task.date) < 300;
  const text = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: sameYear || near ? undefined : 'numeric' });
  if (!task.done && task.date < now) return `Overdue, ${text}`;
  return task.date > now && near ? `${date.toLocaleDateString('en-US', { weekday: 'short' })}, ${text}` : text;
}

function row(task) {
  const late = !task.done && task.date && task.date < today();
  return el('li', {}, el('label', { class: 'task' },
    el('input', { type: 'checkbox', checked: task.done, onchange: (event) => toggle(task, event.target) }),
    el('span', { class: 't' }, task.text),
    el('span', { class: late ? 'when late' : 'when' }, when(task))));
}

function explain(error) {
  if (error.message === 'repeat') return 'Home Base can’t work out when this one repeats next. Check it off in Obsidian instead.';
  if (error.message === 'changed') return 'That file just changed in Obsidian. The list is up to date now, so try again.';
  if (error.name === 'NotFoundError') return 'Home Base can’t find your to-do file. If it moved, choose it again in Settings.';
  if (error.name === 'NotAllowedError') return 'Chrome is blocking changes to your to-do file. Reload this tab and allow access.';
  if (error instanceof TypeError) return 'This file isn’t plain text, so Home Base left it alone. Choose another in Settings.';
  return 'Nothing was saved. Close anything else that is using the file, then try again.';
}

async function change(work) {
  if (busy) return false;
  busy = true;
  let problem = '';
  try {
    await work();
  } catch (error) {
    console.warn(error);
    problem = explain(error);
  }
  busy = false;
  await refresh(true);
  say(problem);
  return !problem;
}

async function toggle(task, box) {
  if (busy) {
    box.checked = !box.checked;
    return;
  }
  await change(async () => {
    const records = await finishedToday();
    if (task.done) {
      const record = records.find((r) => r.raw === task.raw);
      await update(handle, (text) => ({ text: uncheck(text, task, record) }));
      await saveFinished(records.filter((r) => r !== record));
    } else {
      const { record } = await update(handle, (text) => checkOff(text, task, today()));
      await saveFinished([...records, record]);
    }
  });
}

function show(part) {
  $('#todo-connect').hidden = part !== 'connect';
  $('#todo-main').hidden = part !== 'main';
}

function askFor(message, label, action) {
  shown = '';
  $('#todo-left').textContent = '';
  $('#todo-connect p').textContent = message;
  const button = $('#todo-connect button');
  button.textContent = label;
  button.onclick = async () => {
    try {
      await action();
    } catch (error) {
      console.warn(error);
      location.href = 'settings.html'; // the settings page can always show Chrome's prompts
      return;
    }
    refresh(true);
  };
  show('connect');
}

export async function refresh(force = false) {
  if (busy) return;
  try {
    const link = await connection();
    if (link.state === 'none') return askFor('Choose your Obsidian to-do file to see today’s to-dos here.', 'Choose file', chooseFile);
    handle = link.handle;
    if (link.state === 'ask') {
      return askFor(`Chrome needs your OK to open ${handle.name}. Pick “Allow on every visit” if you see it.`, 'Allow access', () => reconnect(link.handle));
    }
    const { text, stamp } = await read(handle);
    const mark = `${stamp}/${today()}`;
    if (!force && mark === shown) return;
    const focused = document.activeElement?.closest?.('#todo-main li') ? document.activeElement.nextSibling.textContent : null;
    const { now, later } = sortTasks(parseTasks(text), today(), new Set((await finishedToday()).map((r) => r.raw)));
    const left = now.filter((t) => !t.done).length;
    $('#todo-left').textContent = left ? `${left} left` : now.length ? 'All done' : '';
    $('#todo-now').replaceChildren(...(now.length ? now.map(row) : [el('li', { class: 'empty' }, 'Nothing to do today.')]));
    $('#todo-later').replaceChildren(...later.map(row));
    $('#todo-more').hidden = !later.length;
    drawMore(later.length);
    if (focused) [...document.querySelectorAll('#todo-main .t')].find((t) => t.textContent === focused)?.previousSibling.focus();
    shown = mark;
    say('');
    show('main');
  } catch (error) {
    console.warn(error);
    shown = '';
    say(explain(error));
  }
}

function drawMore(count) {
  $('#todo-more').textContent = showLater ? 'Hide later dates' : `Show ${count} with later dates`;
  $('#todo-more').setAttribute('aria-expanded', String(showLater));
  $('#todo-later').hidden = !showLater;
}

export function startTodos() {
  $('#todo-more').addEventListener('click', () => {
    showLater = !showLater;
    drawMore($('#todo-later').children.length);
  });
  $('#todo-add').addEventListener('submit', async (event) => {
    event.preventDefault();
    const words = $('#todo-new').value;
    if (!words.trim()) return;
    if (await change(() => update(handle, (text) => ({ text: addTask(text, words, today()) })))) $('#todo-new').value = '';
    $('#todo-new').focus();
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.fileChanged) refresh(true);
  });
  // Pick up edits made in Obsidian.
  setInterval(() => document.hidden || refresh(), 5000);
  document.addEventListener('visibilitychange', () => document.hidden || refresh());
  return refresh(true);
}

import { dateOf, dayOf, daysBetween } from './dates.js';
import { $, el } from './dom.js';
import { chooseFile, connection, read, reconnect, update } from './file.js';
import { addTask, checkOff, parseTasks, sortTasks, uncheck } from './tasks.js';

let handle = null;
let shown = ''; // what is on screen, to skip needless redraws
let showLater = false;
let busy = false;
let last = null; // the to-do just checked off, for Undo
let hideUndo = 0;

const today = () => dayOf(new Date());

function say(message) {
  $('#todo-note').textContent = message;
  $('#todo-note').hidden = !message;
}

function when(task) {
  const now = today();
  const date = dateOf(task.date);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const near = daysBetween(now, task.date) > 0 && daysBetween(now, task.date) < 300;
  const text = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: sameYear || near ? undefined : 'numeric' });
  return near ? `${date.toLocaleDateString('en-US', { weekday: 'short' })}, ${text}` : text;
}

/** Only later to-dos show their date. */
function row(task, dated = false) {
  return el('li', {}, el('label', { class: 'task' },
    el('input', { type: 'checkbox', onchange: (event) => finish(task, event.target) }),
    el('span', { class: 't' }, task.text),
    dated ? el('span', { class: 'when' }, when(task)) : null));
}

function offerUndo(done) {
  clearTimeout(hideUndo);
  last = done;
  $('#todo-undo').hidden = !done;
  if (!done) return;
  $('#todo-undo span').textContent = `Done: ${done.text}`;
  hideUndo = setTimeout(() => offerUndo(null), 15000);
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

async function finish(task, box) {
  if (busy) {
    box.checked = false;
    return;
  }
  await change(async () => {
    const { record } = await update(handle, (text) => checkOff(text, task, today()));
    offerUndo({ text: task.text, record });
  });
}

async function undo() {
  if (!last || busy) return;
  const { record } = last;
  await change(async () => {
    await update(handle, (text) => ({ text: uncheck(text, record) }));
    offerUndo(null);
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
    const { now, later } = sortTasks(parseTasks(text), today());
    $('#todo-left').textContent = now.length ? `${now.length} left` : '';
    $('#todo-now').replaceChildren(...(now.length ? now.map((task) => row(task)) : [el('li', { class: 'empty' }, 'Nothing to do today.')]));
    $('#todo-later').replaceChildren(...later.map((task) => row(task, true)));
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
    if (showLater) $('#todo-lists').scrollTop = $('#todo-later').offsetTop - $('#todo-now').offsetTop;
  });
  $('#todo-undo button').addEventListener('click', undo);
  $('#todo-add').addEventListener('submit', async (event) => {
    event.preventDefault();
    const words = $('#todo-new').value;
    if (!words.trim()) return;
    if (await change(() => update(handle, (text) => ({ text: addTask(text, words, today()) })))) {
      $('#todo-new').value = '';
      const added = $('#todo-now li:last-child');
      added?.scrollIntoView({ block: 'nearest' });
    }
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

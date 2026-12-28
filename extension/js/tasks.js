// Reads and edits Obsidian to-do lines. Pure text in, text out: no file access here.
// Dates and repeats follow the emoji format of the Obsidian Tasks plugin.
import { addDays, dateOf, dayOf, daysBetween, isRealDay } from './dates.js';

const TASK = /^((?:\s|>)*(?:[-*+]|\d+[.)])\s+)\[(.)\](\s+)(.*)$/u;
const FENCE = /^(?:\s|>)*(`{3,}|~{3,})/;
const BLOCK_ID = /\s+\^[\w-]+\s*$/;
const DATE = '\\s*(\\d{4}-\\d{2}-\\d{2})';
const DUE = new RegExp(`(?:📅|📆|🗓)\\uFE0F?${DATE}`, 'u');
const SCHEDULED = new RegExp(`(?:⏳|⌛)\\uFE0F?${DATE}`, 'u');
const START = new RegExp(`🛫\\uFE0F?${DATE}`, 'u');
const DONE = new RegExp(`\\s*✅\\uFE0F?${DATE}`, 'u');
const CREATED = new RegExp(`➕\\uFE0F?${DATE}`, 'u');
const REPEAT = /🔁\uFE0F?\s*([a-zA-Z0-9, !]+)/u;
const ANY_DATE = new RegExp(`(?:📅|📆|🗓|⏳|⌛|🛫|✅|❌|➕)\\uFE0F?${DATE}`, 'gu');
const OTHER_FIELDS = [
  /🔁\uFE0F?\s*[a-zA-Z0-9, !]+/gu,
  /🏁\uFE0F?\s*[a-zA-Z]+/gu,
  /🆔\uFE0F?\s*[\w-]+/gu,
  /⛔\uFE0F?\s*[\w-]+(?:\s*,\s*[\w-]+)*/gu,
  /[🔺⏫🔼🔽⏬]\uFE0F?/gu,
];

// Letters, digits, emoji, _ - and /, with at least one that isn't a digit, as in Obsidian.
const TAG = /(^|\s)#(?!\d+(?:\s|$))[\p{L}\p{M}\p{N}\p{Extended_Pictographic}\uFE0F\u200D_/-]+/gu;

const eolOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n');

function day(pattern, body) {
  const found = body.match(pattern)?.[1];
  return found && isRealDay(found) ? found : null;
}

/** What a person should read: no dates, tags, markers or link brackets. */
function plain(body) {
  let text = body.replace(BLOCK_ID, '').replace(ANY_DATE, '');
  for (const field of OTHER_FIELDS) text = text.replace(field, '');
  // A to-do that is nothing but tags keeps them, so it still shows.
  text = text.replace(TAG, '$1').trim() || text;
  return text
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1')
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseTasks(text) {
  const tasks = [];
  const lines = text.split(/\r?\n/);
  let fence = null;
  let start = 0;
  if (lines[0].replace('\uFEFF', '') === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) start = end + 1;
  }
  for (let index = start; index < lines.length; index++) {
    const raw = lines[index];
    const mark = raw.match(FENCE)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const match = raw.match(TASK);
    if (!match || match[2] === '-') continue; // "-" means cancelled
    const body = match[4];
    const label = plain(body);
    if (!label) continue;
    tasks.push({
      index,
      raw,
      text: label,
      done: /x/i.test(match[2]),
      date: day(DUE, body) ?? day(SCHEDULED, body),
    });
  }
  return tasks;
}

/** Splits unfinished tasks into what shows now and what is tucked away. */
export function sortTasks(tasks, today) {
  const now = [];
  const later = [];
  for (const task of tasks) {
    if (task.done) continue;
    if (task.date && task.date > today) later.push(task);
    else now.push(task);
  }
  const rank = (t) => (t.date ? 0 : 1);
  now.sort((a, b) => rank(a) - rank(b) || (a.date ?? '').localeCompare(b.date ?? '') || a.index - b.index);
  later.sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index);
  return { now, later };
}

/** Next date for a repeat rule, or null when the rule can't be understood. */
export function nextDate(rule, from, today) {
  const { RRule } = globalThis.rrule;
  const whenDone = / when done\s*$/i.test(rule);
  const words = rule.replace(/ when done\s*$/i, '').trim();
  const base = whenDone || !from ? today : from;

  // Plain months and years keep the day, or use the month's last day (Jan 31 -> Feb 28).
  const simple = words.match(/^every\s+(?:(\d+)\s+)?(month|year)s?$/i);
  if (simple) {
    const step = Number(simple[1] ?? 1) * (/year/i.test(simple[2]) ? 12 : 1);
    if (!step) return null;
    const date = dateOf(base);
    const target = new Date(date.getFullYear(), date.getMonth() + step, 1);
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(date.getDate(), last));
    return dayOf(target);
  }

  let options = null;
  try {
    options = RRule.parseText(words);
  } catch {
    return null;
  }
  if (!options || options.freq === undefined || !/^every\b/i.test(words)) return null;
  const next = new RRule({ ...options, dtstart: new Date(`${base}T00:00:00Z`) }).after(new Date(`${base}T23:59:59Z`));
  return next ? next.toISOString().slice(0, 10) : null;
}

/** The fresh copy of a repeating task, with every date moved along by the same amount. */
function nextLine(raw, today) {
  const [, prefix, , gap, body] = raw.match(TASK);
  const rule = body.match(REPEAT)[1];
  const from = day(DUE, body) ?? day(SCHEDULED, body) ?? day(START, body);
  const next = nextDate(rule, from, today);
  if (!next) throw new Error('repeat');
  let copy = body.replace(BLOCK_ID, '').replace(DONE, '').replace(/\s*(?:🆔|⛔)\uFE0F?\s*[\w-]+(?:\s*,\s*[\w-]+)*/gu, '');
  if (from) {
    const shift = daysBetween(from, next);
    for (const pattern of [DUE, SCHEDULED, START]) {
      copy = copy.replace(pattern, (field, old) => (isRealDay(old) ? field.replace(old, addDays(old, shift)) : field));
    }
  }
  copy = copy.replace(CREATED, (field, old) => field.replace(old, today));
  return `${prefix}[ ]${gap}${copy}`;
}

function edit(text, index, raw, change) {
  // Split on \n only, so each line keeps its own \r and nothing else in the file moves.
  const lines = text.split('\n');
  const clean = (line) => line?.replace(/\r$/, '');
  // If lines moved, use the nearest exact match.
  let at = -1;
  lines.forEach((line, i) => {
    if (clean(line) === raw && (at < 0 || Math.abs(i - index) < Math.abs(at - index))) at = i;
  });
  if (at < 0) throw new Error('changed');
  change(lines, at, lines[at].endsWith('\r') ? '\r' : '');
  return lines.join('\n');
}

/** Checks a task off. Returns the new text and a record that lets it be undone. */
export function checkOff(text, { index, raw }, today) {
  const match = raw.match(TASK);
  const next = REPEAT.test(match[4]) ? nextLine(raw, today) : null;
  let line = `${match[1]}[x]${match[3]}${match[4]}`;
  // Only stamp a finish date if this file already uses them.
  if (DONE.test(text) && !DONE.test(line)) {
    const id = line.match(BLOCK_ID)?.[0] ?? '';
    line = `${line.slice(0, line.length - id.length).trimEnd()} ✅ ${today}${id}`;
  }
  let place = index;
  const result = edit(text, index, raw, (lines, at) => {
    const cr = lines[at].endsWith('\r') ? '\r' : '';
    // The next one goes just above, where the Tasks plugin puts it.
    // It always has a line after it, so it needs the file's own line ending.
    const inserted = next === null ? [] : [next + (eolOf(text) === '\r\n' ? '\r' : '')];
    lines.splice(at, 1, ...inserted, line + cr);
    place = at + inserted.length;
  });
  return { text: result, record: { index: place, raw: line, original: raw, next } };
}

/** Unchecks a task, removing the repeat that checking it added if that is still untouched. */
export function uncheck(text, { index, raw, original, next }) {
  return edit(text, index, raw, (lines, at, cr) => {
    lines[at] = original + cr;
    if (next && lines[at - 1]?.replace(/\r$/, '') === next) lines.splice(at - 1, 1);
  });
}

/** Adds a to-do after the last line of the file. */
export function addTask(text, words, today) {
  const label = words.replace(/\s+/g, ' ').trim();
  const line = `- [ ] ${label}${DUE.test(label) ? '' : ` 📅 ${today}`}`;
  const eol = eolOf(text);
  const body = text.trimEnd();
  if (!body) return `${text}${line}${eol}`;
  const tail = text.slice(body.length);
  return `${body}${eol}${line}${tail || eol}`;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { addTask, checkOff, nextDate, parseTasks, sortTasks, uncheck } from '../extension/js/tasks.js';

vm.runInThisContext(`(function(){var exports,module,define;${readFileSync(new URL('../extension/vendor/rrule.min.js', import.meta.url))}}).call(globalThis)`);
if (!globalThis.rrule) throw new Error('rrule did not load');

const FILE = `# Chores
- [x] water office fern 🔁 every week 📅 2026-12-27
- [ ] return library books 📅 2027-01-07
- [x] buy lightbulbs
- [x] look up trains in [[France]]
- [ ] Email Alex about paint 📅 2027-01-05
`;
const T = '2026-12-28';
const line = (text, part) => parseTasks(text).find((t) => t.raw.includes(part));

test('reads the real file format', () => {
  const tasks = parseTasks(FILE);
  assert.deepEqual(tasks.map((t) => [t.text, t.done, t.date]), [
    ['water office fern', true, '2026-12-27'],
    ['return library books', false, '2027-01-07'],
    ['buy lightbulbs', true, null],
    ['look up trains in France', true, null],
    ['Email Alex about paint', false, '2027-01-05'],
  ]);
});

test('ignores code blocks, properties, cancelled and empty items', () => {
  const text = '---\ntags: x\n---\n```\n- [ ] no\n```\n- [-] no\n- [ ] \n  * [ ] **yes** [a|b](http://x.y) ⏫ 📅 2026-12-28 ^id1\n1. [/] half';
  assert.deepEqual(parseTasks(text).map((t) => t.text), ['yes a|b', 'half']);
});

test('sorts overdue, today, undated, later, and leaves out finished', () => {
  const text = '- [ ] none\n- [ ] later 📅 2027-01-01\n- [x] old\n- [ ] today 📅 2026-12-28\n- [ ] late 📅 2026-12-20\n- [x] fin 📅 2026-12-28 ✅ 2026-12-28';
  const { now, later } = sortTasks(parseTasks(text), T);
  assert.deepEqual(now.map((t) => t.text), ['late', 'today', 'none']);
  assert.deepEqual(later.map((t) => t.text), ['later']);
});

test('checking off changes one line and can be undone', () => {
  for (const file of [FILE, FILE.replaceAll('\n', '\r\n')]) {
    const task = line(file, 'Alex');
    const { text, record } = checkOff(file, task, T);
    assert.equal(text, file.replace('- [ ] Email', '- [x] Email'));
    assert.equal(uncheck(text, record), file);
  }
});

test('a repeating to-do gets its next copy above, and undo removes it', () => {
  for (const eol of ['\n', '\r\n']) {
    for (const end of [eol, '']) {
      const file = `- [ ] a${eol}- [ ] water office fern 🔁 every week 📅 2026-12-27${end}`;
      const { text, record } = checkOff(file, line(file, 'fern'), T);
      assert.equal(text, `- [ ] a${eol}- [ ] water office fern 🔁 every week 📅 2027-01-03${eol}- [x] water office fern 🔁 every week 📅 2026-12-27${end}`);
      assert.equal(uncheck(text, record), file);
    }
  }
});

test('repeat keeps start and due dates the same distance apart', () => {
  const file = '- [ ] x 🔁 every month 🛫 2026-01-29 📅 2026-01-31 ^abc';
  const { text } = checkOff(file, line(file, 'x'), T);
  assert.equal(text.split('\n')[0], '- [ ] x 🔁 every month 🛫 2026-02-26 📅 2026-02-28');
});

test('adds a finish date only when the file uses them', () => {
  const file = '- [x] a ✅ 2026-12-01\n- [ ] b ^id';
  const { text, record } = checkOff(file, line(file, ' b'), T);
  assert.equal(text, '- [x] a ✅ 2026-12-01\n- [x] b ✅ 2026-12-28 ^id');
  assert.equal(uncheck(text, record), file);
});

test('hides tags but keeps other # text', () => {
  const text = '- [ ] #chores wash car #home/garage 📅 2026-12-28 #q1\n- [ ] fix issue #42 in C#\n- [ ] #errand\n- [ ] see [[Note#Part|it]] #🏠';
  assert.deepEqual(parseTasks(text).map((t) => t.text), ['wash car', 'fix issue #42 in C#', '#errand', 'see it']);
  assert.match(checkOff(text, parseTasks(text)[0], T).text, /^- \[x\] #chores wash car #home\/garage 📅 2026-12-28 #q1\n/);
});

test('undo picks the right line when two look the same', () => {
  const file = '- [x] water\n- [ ] a\n- [ ] water\n';
  const { text, record } = checkOff(file, parseTasks(file)[2], T);
  assert.equal(uncheck(text, record), file);
});

test('repeat rules', () => {
  const cases = {
    'every day': '2026-12-29', 'every 3 days': '2026-12-31', 'every week': '2027-01-04', 'every 2 weeks': '2027-01-11',
    'every week on Sunday': '2027-01-03', 'every weekday': '2026-12-29', 'every month on the 1st': '2027-01-01',
    'every month': '2027-01-28', 'every year': '2027-12-28', 'every 3 months': '2027-03-28', 'every month on the last Friday': '2027-01-29',
  };
  for (const [rule, want] of Object.entries(cases)) assert.equal(nextDate(rule, T, T), want, rule);
  assert.equal(nextDate('every week when done', '2026-11-01', T), '2027-01-04');
  assert.equal(nextDate('every blue moon', T, T), null);
});

test('an unreadable repeat is refused rather than lost', () => {
  const file = '- [ ] x 🔁 every blue moon 📅 2026-12-28';
  assert.throws(() => checkOff(file, line(file, 'x'), T), /repeat/);
});

test('finds a line that moved, refuses one that is gone', () => {
  const task = line(FILE, 'Alex');
  assert.match(checkOff(`- [ ] new\n${FILE}`, task, T).text, /- \[x\] Email Alex/);
  assert.throws(() => checkOff(FILE.replace('Alex', 'Sam'), task, T), /changed/);
});

test('adds to the bottom', () => {
  assert.equal(addTask('- [ ] a\n', ' call  mom ', T), '- [ ] a\n- [ ] call mom 📅 2026-12-28\n');
  assert.equal(addTask('- [ ] a', 'b', T), '- [ ] a\n- [ ] b 📅 2026-12-28\n');
  assert.equal(addTask('- [ ] a\r\n', 'b', T), '- [ ] a\r\n- [ ] b 📅 2026-12-28\r\n');
  assert.equal(addTask('', 'b 📅 2027-01-01', T), '- [ ] b 📅 2027-01-01\n');
});

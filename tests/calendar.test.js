import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarAddress, eventsOn, readEvents } from '../extension/js/calendar.js';

process.env.TZ = 'America/New_York';
const cal = (body) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:x\r\nBEGIN:VTIMEZONE\r\nTZID:America/New_York\r\nBEGIN:DAYLIGHT\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\nTZNAME:EDT\r\nDTSTART:19700308T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\nTZNAME:EST\r\nDTSTART:19701101T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n${body.trim().replace(/\n/g, '\r\n')}\r\nEND:VCALENDAR\r\n`;
const ev = (uid, lines) => `BEGIN:VEVENT\nUID:${uid}\n${lines}\nEND:VEVENT\n`;
const NY = ';TZID=America/New_York:';
const read = (body) => readEvents(cal(body), '2026-12-28', 7);
const at = (events, day) => eventsOn(events, day).map((e) => e.title);

test('one-off events, time zones and all-day ends', () => {
  const events = read(
    ev('1', 'SUMMARY:Utc\nDTSTART:20261229T150000Z\nDTEND:20261229T160000Z') +
    ev('2', `SUMMARY:Local\nDTSTART${NY}20261229T090000\nDTEND${NY}20261229T093000`) +
    ev('3', 'SUMMARY:Trip\nDTSTART;VALUE=DATE:20261231\nDTEND;VALUE=DATE:20270102') +
    ev('4', 'SUMMARY:Past\nDTSTART:20261201T150000Z\nDTEND:20261201T160000Z') +
    ev('5', 'SUMMARY:Off\nSTATUS:CANCELLED\nDTSTART:20261229T150000Z\nDTEND:20261229T160000Z') +
    ev('6', 'SUMMARY:After\nDTSTART;VALUE=DATE:20270104\nDTEND;VALUE=DATE:20270105'));
  assert.deepEqual(at(events, '2026-12-29'), ['Local', 'Utc']);
  assert.equal(new Date(events.find((e) => e.title === 'Utc').from).getHours(), 10);
  assert.deepEqual(['30', '31'].map((d) => at(events, `2026-12-${d}`)), [[], ['Trip']]);
  assert.deepEqual(['01', '02', '03'].map((d) => at(events, `2027-01-${d}`)), [['Trip'], [], []]);
  assert.equal(events.length, 3);
});

test('repeats with a skipped, a moved and a cancelled one', () => {
  const events = read(
    ev('r', `SUMMARY:Daily\nDTSTART${NY}20200101T080000\nDTEND${NY}20200101T083000\nRRULE:FREQ=DAILY\nEXDATE${NY}20261229T080000`) +
    ev('r', `SUMMARY:Moved\nRECURRENCE-ID${NY}20261230T080000\nDTSTART${NY}20261230T200000\nDTEND${NY}20261230T210000`) +
    ev('r', `SUMMARY:Gone\nSTATUS:CANCELLED\nRECURRENCE-ID:20261231T130000Z\nDTSTART${NY}20261231T080000\nDTEND${NY}20261231T083000`) +
    ev('r', `SUMMARY:Pulled in\nRECURRENCE-ID${NY}20270220T080000\nDTSTART${NY}20270102T120000\nDTEND${NY}20270102T130000`));
  const days = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
  assert.deepEqual(days.map((d) => at(events, d)), [['Daily'], [], ['Moved'], [], ['Daily'], ['Daily', 'Pulled in'], ['Daily']]);
  assert.equal(new Date(eventsOn(events, days[0])[0].from).getHours(), 8);
});

test('yearly all-day repeat and overnight event', () => {
  const events = read(
    ev('b', 'SUMMARY:Birthday\nDTSTART;VALUE=DATE:19900101\nDTEND;VALUE=DATE:19900102\nRRULE:FREQ=YEARLY') +
    ev('n', `SUMMARY:Party\nDTSTART${NY}20261231T210000\nDTEND${NY}20270101T010000`));
  assert.deepEqual(at(events, '2026-12-31'), ['Party']);
  assert.deepEqual(at(events, '2027-01-01'), ['Birthday', 'Party']);
});

test('only Google iCal addresses', () => {
  assert.ok(calendarAddress(' https://calendar.google.com/calendar/ical/a%40b.com/private-1/basic.ics '));
  assert.ok(calendarAddress('webcal://calendar.google.com/calendar/ical/a/private-1/basic.ics'));
  for (const bad of ['', 'nope', 'https://evil.com/calendar/ical/a/basic.ics', 'https://calendar.google.com/calendar/u/0/r', 'http://calendar.google.com/calendar/ical/a/basic.ics'])
    assert.equal(calendarAddress(bad), null);
});

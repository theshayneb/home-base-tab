import test from 'node:test';
import assert from 'node:assert/strict';
import { readSetup, writeSetup } from '../extension/js/setup.js';

const ical = 'https://calendar.google.com/calendar/ical/a/private-1/basic.ics';

test('a setup comes back the same', () => {
  const links = [{ id: '1', url: 'https://example.com/', name: 'Example', group: 'Fun', icon: 'https://example.com/i.png', picture: 'data:image/svg+xml,x' }];
  const calendars = [{ id: 'a', name: 'Mine', color: '#e0468f', url: ical }];
  const back = readSetup(writeSetup({ links, calendars, theme: 'dark' }));
  const plain = (items) => items.map(({ id, ...rest }) => rest);
  assert.deepEqual(plain(back.links), plain(links));
  assert.deepEqual(plain(back.calendars), plain(calendars));
  assert.equal(back.theme, 'dark');
});

test('unsafe or odd parts are left out, and other files refused', () => {
  const back = readSetup(writeSetup({
    links: [{ url: 'javascript:alert(1)' }, null, { url: 'https://ok.com', name: 5, icon: 'javascript:1', picture: 'https://spy.com/x.png' }],
    calendars: [{ name: '', color: 'red', url: 'https://spy.com/x.ics' }], theme: 'pink',
  }));
  assert.equal(back.links.length, 1);
  assert.deepEqual([back.links[0].name, back.links[0].icon, back.links[0].picture], ['ok.com', '', '']);
  assert.deepEqual([back.calendars[0].name, back.calendars[0].color, back.calendars[0].url], ['Calendar', '#5b7fd1', '']);
  assert.equal(back.theme, 'auto');
  for (const bad of ['', 'hi', '{}', '[]', 'null']) assert.throws(() => readSetup(bad));
});

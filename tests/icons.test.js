import test from 'node:test';
import assert from 'node:assert/strict';
import { nameFor, tone, webAddress } from '../extension/js/icons.js';

test('tells color icons from black and white ones', () => {
  const svg = (paint) => `<svg xmlns="http://www.w3.org/2000/svg"><path ${paint} d="M0 0h9"/></svg>`;
  for (const paint of ['fill="#e1306c"', 'fill="#f00"', 'fill="red"', 'style="fill:rgb(10, 200, 90)"', 'fill="#fff" stroke="#00a"']) assert.equal(tone(svg(paint)), 'color', paint);
  for (const paint of ['fill="currentColor"', '', 'fill="#000"', 'fill="#222326" stroke="#fff"', 'fill="none" stroke="black"']) assert.equal(tone(svg(paint)), 'plain', paint);
  for (const paint of ['fill="#fff"', 'fill="white"']) assert.equal(tone(svg(paint)), 'white', paint);
});

test('names and addresses', () => {
  assert.equal(nameFor('https://www.instagram.com/x'), 'Instagram');
  assert.equal(nameFor('https://www.bbc.co.uk/'), 'Bbc');
  assert.equal(webAddress('instagram.com'), 'https://instagram.com/');
  for (const bad of ['', 'hello', 'javascript:alert(1)', 'file:///c:/x']) assert.equal(webAddress(bad), null, bad);
});

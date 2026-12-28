import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { match, nameFor, tone, webAddress } from '../extension/js/icons.js';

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

test('best matches come first', () => {
  const list = ['the-weather-channel', 'amazon-music', 'amazon', 'suno', 'sun', 'amazon-icon', 'sun-with-face'].map((name) => ({ name, words: name.split('-') }));
  const names = (text) => match(list, text).map((e) => e.name);
  assert.deepEqual(names('Amazon'), ['amazon', 'amazon-icon', 'amazon-music']);
  assert.deepEqual(names('sun'), ['sun', 'sun-with-face', 'suno']);
  assert.deepEqual(names('weather channel'), ['the-weather-channel']);
  assert.deepEqual(names('zzz'), []);
});

test('the packed library is all color, still, and script-free', () => {
  const folder = new URL('../extension/icons/library/', import.meta.url);
  let count = 0;
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.json'))) {
    for (const [name, icon] of Object.entries(JSON.parse(readFileSync(new URL(file, folder))))) {
      count++;
      assert.equal(tone(icon[4]), 'color', name);
      assert.doesNotMatch(icon[4], /<(script|animate|foreignObject|image)/i, name);
    }
  }
  assert.ok(count > 9000);
});

// Packs color icons into extension/icons/library/, so searching works without the internet.
// Run: npm i --no-save @iconify-json/{logos,thesvg-color,selfhst,flat-color-icons,fluent-emoji-flat,meteocons} && node tools/build-icons.mjs [node_modules folder]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tone } from '../extension/js/icons.js';

const from = process.argv[2] ?? 'node_modules';
const to = new URL('../extension/icons/library/', import.meta.url);
const BIGGEST = 12000; // characters; larger ones are detailed drawings that don't suit a tile
const SETS = {
  logos: () => true,
  'thesvg-color': (n) => !/-(dark|light|mono)$/.test(n),
  selfhst: (n) => !/-(dark|light)$/.test(n),
  meteocons: (n) => n.endsWith('-fill') && !/beaufort|alert|raindrop-measure|pressure|barometer/.test(n),
  'flat-color-icons': () => true,
  'fluent-emoji-flat': (n) => !/(^|-)(light|medium|dark)$|medium-(light|dark)|^(flag|clock)-|ideograph|button$|japanese/.test(n),
};
mkdirSync(to, { recursive: true });
const brands = new Set();
for (const [set, wanted] of Object.entries(SETS)) {
  const data = JSON.parse(readFileSync(`${from}/@iconify-json/${set}/icons.json`));
  const icons = {};
  for (const [name, icon] of Object.entries(data.icons)) {
    if (icon.hidden || !wanted(name)) continue;
    // Calm page: no moving pictures.
    const body = icon.body.replace(/<animate\w*\b[^>]*?(?:\/>|>[\s\S]*?<\/animate\w*>)/g, '');
    if (body.length > BIGGEST || /<(image|script|foreignObject)\b/i.test(body) || tone(body) !== 'color') continue;
    // The logo sets overlap: keep the first of each brand from thesvg-color and selfhst.
    if (set === 'thesvg-color' || set === 'selfhst') {
      if (brands.has(name)) continue;
      brands.add(name);
    }
    icons[name] = [icon.left ?? data.left ?? 0, icon.top ?? data.top ?? 0, icon.width ?? data.width ?? 16, icon.height ?? data.height ?? 16, body];
  }
  const text = JSON.stringify(icons);
  writeFileSync(new URL(`${set}.json`, to), text);
  console.log(set, Object.keys(icons).length, `${(text.length / 1e6).toFixed(1)} MB`);
}

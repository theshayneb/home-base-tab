// Finds pictures for a link: from the website itself, or from the icon library packed into Home Base.
const GOOD = 96;

function measure(src) {
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (size) => {
      clearTimeout(timer);
      resolve({ src, size });
    };
    const timer = setTimeout(() => finish(0), 8000);
    image.referrerPolicy = 'no-referrer';
    image.onload = () => finish(Math.min(image.naturalWidth, image.naturalHeight));
    image.onerror = () => finish(0);
    image.src = src;
  });
}

/** Every usable icon for a website, best first. */
export async function siteIcons(address) {
  const { origin } = new URL(address);
  const service = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=256&url=${encodeURIComponent(origin)}`;
  const found = await Promise.all([`${origin}/apple-touch-icon.png`, service, `${origin}/favicon.ico`].map(measure));
  // 16px is the service's "no icon" globe, or too small to look right on a tile.
  const usable = found.filter((f) => f.size > 16);
  const good = usable.filter((f) => f.size >= GOOD);
  const small = usable.filter((f) => f.size < GOOD).sort((a, b) => b.size - a.size);
  return [...good, ...small].map((f) => f.src);
}

/** Looks at the colors an icon is drawn with: 'color', 'plain' (black or gray) or 'white'. */
export function tone(svg) {
  const colors = [];
  for (const [, hex] of svg.matchAll(/#([0-9a-f]{3,8})\b/gi)) {
    const full = hex.length < 6 ? [...hex.slice(0, 3)].map((c) => c + c).join('') : hex;
    colors.push([0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)));
  }
  for (const [, r, g, b] of svg.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/gi)) colors.push([r, g, b].map(Number));
  if (colors.some((c) => Math.max(...c) - Math.min(...c) > 30)) return 'color';
  if (/(?:fill|stroke|stop-color)[=:]\s*"?(?!none|currentcolor|black|white|gr[ae]y|transparent|inherit|url)[a-z]{3,}/i.test(svg)) return 'color';
  const dark = colors.some((c) => Math.min(...c) < 225) || /currentcolor|black|gr[ae]y/i.test(svg);
  const white = colors.length > 0 || /(?:fill|stroke)[=:]\s*"?white/i.test(svg);
  return white && !dark ? 'white' : 'plain';
}

const SETS = ['logos', 'thesvg-color', 'selfhst', 'meteocons', 'flat-color-icons', 'fluent-emoji-flat'];
const BRANDS = new Set(['logos', 'thesvg-color', 'selfhst']);
let library = null;

/** Every packed icon, as { name, words, icon, brand }. Loaded on the first search. */
function openLibrary() {
  library ??= Promise.all(SETS.map(async (set) => {
    const icons = await (await fetch(new URL(`../icons/library/${set}.json`, import.meta.url))).json();
    return Object.entries(icons).map(([name, icon]) => ({ name, words: name.split('-'), icon, brand: BRANDS.has(set) }));
  })).then((sets) => sets.flat());
  library.catch(() => (library = null));
  return library;
}

// Everyday words, and the pictures that suit them.
const ALSO = {
  weather: ['partly cloudy day', 'clear day', 'sun', 'sun behind cloud', 'cloud', 'rain', 'thunderstorms', 'snow', 'rainbow', 'umbrella'],
  forecast: ['partly cloudy day', 'clear day', 'sun', 'rain'],
  mail: ['envelope', 'gmail', 'outlook'], email: ['envelope', 'gmail', 'outlook'],
  money: ['money bag', 'dollar', 'bank', 'credit card'], bank: ['bank', 'money bag', 'credit card'], budget: ['money bag', 'bar chart', 'coin'], finance: ['bank', 'money bag', 'bar chart'],
  shopping: ['shopping cart', 'shopping bags', 'shop'], store: ['shop', 'shopping cart'],
  movies: ['clapper board', 'popcorn', 'film', 'movie camera'], tv: ['television', 'clapper board', 'popcorn'], video: ['movie camera', 'television'],
  music: ['musical note', 'headphone', 'radio'], photos: ['camera', 'framed picture', 'gallery'], news: ['newspaper', 'news'],
  recipes: ['cooking', 'fork and knife', 'pot of food'], food: ['fork and knife', 'pizza', 'hamburger'],
  travel: ['airplane', 'world map', 'luggage'], maps: ['world map', 'compass', 'round pushpin'], games: ['video game', 'joystick', 'game die'],
  books: ['books', 'open book'], home: ['house', 'house with garden', 'home'], work: ['briefcase', 'laptop'], school: ['graduation cap', 'school', 'books'],
  health: ['stethoscope', 'red heart', 'hospital'], fitness: ['running shoe', 'person lifting weights'], calendar: ['calendar', 'planner'],
  crafts: ['scissors', 'artist palette', 'yarn', 'thread', 'sparkles'], craft: ['scissors', 'artist palette', 'yarn', 'thread', 'sparkles'], art: ['artist palette', 'paintbrush', 'framed picture'],
  silhouette: ['scissors', 'artist palette', 'bust in silhouette'], pets: ['paw prints', 'dog face', 'cat face'], garden: ['potted plant', 'sunflower', 'seedling'],
};

const split = (text) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** How well a name fits: 0 is perfect, null is no match. */
function fit(entry, words) {
  const name = words.join('-');
  if (entry.name === name) return 0;
  if (entry.name === `${name}-icon` || entry.name === `${name}-fill`) return 1;
  if (words.every((word) => entry.words.includes(word))) return 2;
  if (words.every((word) => entry.words.some((w) => w.startsWith(word)))) return 3;
  const joined = words.join('');
  if (joined.length >= 4 && entry.words.join('').includes(joined)) return 4;
  return null;
}

/** Best matches in a list of { name, words }. */
export function match(entries, text) {
  const words = split(text);
  if (!words.length) return [];
  return entries
    .map((entry, order) => ({ entry, order, score: fit(entry, words) }))
    .filter((found) => found.score !== null)
    .sort((a, b) => a.score - b.score || (a.score && a.entry.words.length - b.entry.words.length) || a.order - b.order)
    .map((found) => found.entry);
}

const asPicture = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** Finds color icons. Nothing leaves the computer. */
export async function searchIcons(text, count = 30) {
  const entries = await openLibrary();
  const pictures = entries.filter((entry) => !entry.brand);
  const suited = (phrase) => {
    const found = match(pictures, phrase);
    return (found.length ? found : match(entries, phrase)).slice(0, 2);
  };
  const also = split(text).flatMap((word) => (ALSO[word] ?? []).map(suited));
  const direct = match(entries, text);
  // Leave room for the everyday pictures when there are any.
  const picked = [...direct.slice(0, also.length ? 10 : count), ...also.flat(), ...direct.slice(10)];
  return [...new Set(picked)].slice(0, count).map(({ words, icon: [left, top, width, height, body] }) => ({
    name: words.filter((word) => word !== 'fill').join(' '),
    src: asPicture(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${Math.round((256 * width) / height)}" height="256" viewBox="${left} ${top} ${width} ${height}">${body}</svg>`),
  }));
}

/** A few black icons from Iconify, as extras. Only the search words are sent. */
export async function searchPlainIcons(text, count = 12) {
  const ask = { credentials: 'omit', signal: AbortSignal.timeout(10000) };
  const reply = await fetch(`https://api.iconify.design/search?limit=32&query=${encodeURIComponent(text)}`, ask);
  if (!reply.ok) throw new Error(`Icon search answered ${reply.status}`);
  const names = (await reply.json()).icons.filter((name) => /^[a-z0-9-]+:[a-z0-9-]+$/.test(name)).slice(0, count);
  const loaded = await Promise.allSettled(names.map(async (name) => {
    const icon = await fetch(`https://api.iconify.design/${name.replace(':', '/')}.svg?height=256`, ask);
    const svg = await icon.text();
    if (!icon.ok || !svg.startsWith('<svg') || tone(svg) === 'white') throw new Error('No icon came back');
    return { name: name.split(':')[1].replaceAll('-', ' '), src: asPicture(svg) };
  }));
  return loaded.flatMap((icon) => icon.value ?? []);
}

/** Shrinks a chosen picture so it can be kept with the link. */
export async function pictureToIcon(file) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, 256 / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/** "https://www.instagram.com/x" -> "Instagram" */
export function nameFor(address) {
  const parts = new URL(address).hostname.replace(/^www\./, '').split('.');
  const short = parts.length > 2 && parts.at(-1).length === 2 && parts.at(-2).length <= 3 ? parts.at(-3) : parts.at(-2) ?? parts[0];
  return short.charAt(0).toUpperCase() + short.slice(1);
}

/** Adds https:// when it is missing. Returns null if it isn't a web address. */
export function webAddress(input) {
  const text = input.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    const real = url.hostname.includes('.') || url.hostname === 'localhost';
    return /^https?:$/.test(url.protocol) && real ? url.href : null;
  } catch {
    return null;
  }
}

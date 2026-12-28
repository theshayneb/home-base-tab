// Finds pictures for a link: from the website itself, or by searching the Iconify library.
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

// Iconify's color sets. A plain search fills up with black icons before it gets to these.
const SETS = [
  { prefixes: 'logos,thesvg-color,selfhst,streamline-color', most: 26 },
  { prefixes: 'flat-color-icons,fluent-color,fluent-emoji-flat,meteocons,twemoji', most: 14 },
  { prefixes: '', most: 14 },
];

async function names(words, { prefixes, most }) {
  const url = `https://api.iconify.design/search?limit=96&query=${encodeURIComponent(words)}${prefixes && `&prefixes=${prefixes}`}`;
  const reply = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(15000) });
  if (!reply.ok) throw new Error(`Icon search answered ${reply.status}`);
  const { icons } = await reply.json();
  const wanted = words.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const exact = (name) => ([wanted, `${wanted}-icon`].includes(name.split(':')[1]) ? 0 : 1);
  return icons
    .filter((name) => /^[a-z0-9-]+:[a-z0-9-]+$/.test(name))
    .sort((x, y) => exact(x) - exact(y))
    .slice(0, most);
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

/** Searches Iconify, color icons first. Only the search words are sent. */
export async function searchIcons(words, count = 24) {
  const lists = await Promise.allSettled(SETS.map((set) => names(words, set)));
  if (lists.every((list) => list.status === 'rejected')) throw lists[0].reason;
  const wanted = [...new Set(lists.flatMap((list) => list.value ?? []))];
  const loaded = await Promise.allSettled(wanted.map(async (name) => {
    const reply = await fetch(`https://api.iconify.design/${name.replace(':', '/')}.svg?height=256`, { credentials: 'omit', signal: AbortSignal.timeout(15000) });
    const svg = await reply.text();
    if (!reply.ok || !svg.startsWith('<svg') || svg.length > 300000) throw new Error('No icon came back');
    return { name: name.split(':')[1].replaceAll('-', ' '), svg, tone: tone(svg) };
  }));
  const seen = new Set();
  const found = loaded.flatMap((icon) => icon.value ?? [])
    .filter((icon) => icon.tone !== 'white' && !seen.has(icon.svg) && seen.add(icon.svg)); // white would vanish on a tile
  if (wanted.length && !loaded.some((icon) => icon.status === 'fulfilled')) throw new Error('No icons loaded');
  // The picture itself is kept with the link, so it never has to be asked for again.
  return [...found.filter((icon) => icon.tone === 'color'), ...found.filter((icon) => icon.tone === 'plain')]
    .slice(0, count)
    .map((icon) => ({ name: icon.name, src: `data:image/svg+xml,${encodeURIComponent(icon.svg)}` }));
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

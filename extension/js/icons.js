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

/** Searches Iconify. Full-color icons come first. Only the search words are sent. */
export async function searchIcons(words, count = 18) {
  const reply = await fetch(`https://api.iconify.design/search?limit=96&query=${encodeURIComponent(words)}`, { credentials: 'omit', signal: AbortSignal.timeout(15000) });
  if (!reply.ok) throw new Error(`Icon search answered ${reply.status}`);
  const { icons, collections = {} } = await reply.json();
  const plain = (name) => (collections[name.split(':')[0]]?.palette ? 0 : 1);
  return icons
    .filter((name) => /^[a-z0-9-]+:[a-z0-9-]+$/.test(name))
    .sort((a, b) => plain(a) - plain(b))
    .slice(0, count)
    .map((name) => ({ name: name.split(':')[1].replaceAll('-', ' '), src: `https://api.iconify.design/${name.replace(':', '/')}.svg?height=256` }));
}

/** Copies a found icon, so the link keeps it without asking for it again. */
export async function keepIcon(src) {
  const reply = await fetch(src, { credentials: 'omit', signal: AbortSignal.timeout(15000) });
  const text = await reply.text();
  if (!reply.ok || !text.startsWith('<svg')) throw new Error('No icon came back');
  return `data:image/svg+xml,${encodeURIComponent(text)}`;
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

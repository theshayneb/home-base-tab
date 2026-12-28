// Finds a good picture for a website: its own app icon first, then Google's icon service.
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

export async function findIcon(address) {
  const { origin } = new URL(address);
  const service = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=256&url=${encodeURIComponent(origin)}`;
  const found = await Promise.all([`${origin}/apple-touch-icon.png`, service, `${origin}/favicon.ico`].map(measure));
  const best = found.find((f) => f.size >= GOOD) ?? found.sort((a, b) => b.size - a.size)[0];
  // 16px is the service's "no icon" globe, or too small to look right on a tile.
  return best.size > 16 ? best.src : '';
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

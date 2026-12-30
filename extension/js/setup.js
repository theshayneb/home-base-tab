// Carries links, icons, calendars and appearance to another computer in one file.
import { calendarAddress } from './calendar.js';
import { webAddress } from './icons.js';

const KIND = 'home-base-setup';
const words = (value, most) => (typeof value === 'string' ? value.trim().slice(0, most) : '');
const list = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);

export const writeSetup = ({ links, calendars, theme }) => JSON.stringify({ kind: KIND, version: 1, theme, links, calendars }, null, 1);

/** Reads a saved setup, keeping only what Home Base understands. Throws if it isn't one. */
export function readSetup(text) {
  const data = JSON.parse(text);
  if (data?.kind !== KIND || !Array.isArray(data.links) || !Array.isArray(data.calendars)) throw new Error('not a setup');
  const links = list(data.links).flatMap((link) => {
    const url = webAddress(words(link.url, 4000));
    if (!url) return [];
    return [{
      id: crypto.randomUUID(),
      url,
      name: words(link.name, 200) || new URL(url).hostname,
      group: words(link.group, 200),
      icon: /^(https?:\/\/|data:image\/)/i.test(link.icon) ? link.icon : '',
      picture: /^data:image\//i.test(link.picture) ? link.picture : '',
    }];
  });
  const calendars = list(data.calendars).map((calendar) => ({
    id: crypto.randomUUID(),
    name: words(calendar.name, 200) || 'Calendar',
    color: /^#[0-9a-f]{6}$/i.test(calendar.color) ? calendar.color : '#5b7fd1',
    url: calendarAddress(words(calendar.url, 4000)) ?? '',
  }));
  return { links, calendars, theme: ['light', 'dark'].includes(data.theme) ? data.theme : 'auto' };
}

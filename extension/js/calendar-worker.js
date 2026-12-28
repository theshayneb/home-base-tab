// Big calendars take a moment to read, so it happens off the page.
import { readEvents } from './calendar.js';

self.onmessage = ({ data: { id, text, firstDay, count } }) => {
  try {
    self.postMessage({ id, events: readEvents(text, firstDay, count) });
  } catch {
    self.postMessage({ id, error: 'unreadable' });
  }
};

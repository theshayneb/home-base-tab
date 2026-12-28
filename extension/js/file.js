// The one place that touches the Obsidian file.
import { loadFile, save, saveFile } from './store.js';

const ACCESS = { mode: 'readwrite' };

/** Opens Chrome's file picker. Returns the chosen file, or null if it was closed. */
export async function chooseFile() {
  try {
    const [handle] = await showOpenFilePicker({
      id: 'todo',
      startIn: 'documents',
      types: [{ description: 'Obsidian notes', accept: { 'text/markdown': ['.md'] } }],
    });
    await saveFile(handle);
    // If this is turned down or missed, the page shows an "Allow access" button instead.
    await handle.requestPermission(ACCESS).catch(console.warn);
    await save('fileChanged', Date.now()); // tells other open tabs
    return handle;
  } catch (error) {
    if (error.name === 'AbortError') return null;
    throw error;
  }
}

/** state: "none" (not chosen), "ask" (Chrome wants a click first) or "ready". */
export async function connection() {
  const handle = await loadFile();
  if (!handle) return { state: 'none' };
  return { state: (await handle.queryPermission(ACCESS)) === 'granted' ? 'ready' : 'ask', handle };
}

export const reconnect = async (handle) => (await handle.requestPermission(ACCESS)) === 'granted';

export async function read(handle) {
  const file = await handle.getFile();
  // "fatal" refuses anything that isn't plain text, so a save can never garble it.
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
  return { text, stamp: `${file.lastModified}/${file.size}` };
}

/** Reads the newest version, applies one change and saves. One at a time, across all tabs. */
export function update(handle, change) {
  return navigator.locks.request('todo-file', async () => {
    const { text, stamp } = await read(handle);
    const { text: next, ...rest } = change(text);
    const file = await handle.getFile();
    if (`${file.lastModified}/${file.size}` !== stamp) throw new Error('changed');
    const writer = await handle.createWritable();
    try {
      await writer.write(next);
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    return rest;
  });
}

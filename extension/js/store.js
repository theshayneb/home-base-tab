// Everything is kept on this computer. Settings go in extension storage, the file link in IndexedDB.
export const CALENDARS = [
  { id: 'shayne', name: 'Shayne', color: '#e0468f', url: '' },
  { id: 'couple', name: 'Couple’s Calendar', color: '#189c9a', url: '' },
];

export async function load(key, fallback) {
  return (await chrome.storage.local.get(key))[key] ?? fallback;
}
export const save = (key, value) => chrome.storage.local.set({ [key]: value });

function handles(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('home-base', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handles');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = run(open.result.transaction('handles', mode).objectStore('handles'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.transaction.oncomplete = () => open.result.close();
    };
  });
}
export const loadFile = () => handles('readonly', (store) => store.get('todo'));
export const saveFile = (handle) => handles('readwrite', (store) => store.put(handle, 'todo'));

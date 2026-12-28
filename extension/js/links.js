import { $, el, icon } from './dom.js';
import { findIcon, nameFor, pictureToIcon, webAddress } from './icons.js';
import { load, save } from './store.js';

let links = [];
let dragged = null;
let editing = null; // id of the link in the dialog, or null for a new one
let picture; // undefined: unchanged, '': go back to automatic, otherwise a chosen picture

const store = () => save('links', links);

/** Links in the order they show: ungrouped first, then each group. */
function groups() {
  const map = new Map([['', []]]);
  for (const link of links) {
    if (!map.has(link.group)) map.set(link.group, []);
    map.get(link.group).push(link);
  }
  return map;
}

function letter(link) {
  return el('i', { class: 'letter', 'aria-hidden': 'true' }, [...link.name][0].toUpperCase());
}

function tile(link) {
  const src = link.picture || link.icon;
  const face = src ? el('img', { src, alt: '', draggable: false, referrerPolicy: 'no-referrer' }) : letter(link);
  if (src) face.addEventListener('error', () => face.replaceWith(letter(link)));
  const node = el('div', { class: 'tile card', draggable: 'true' },
    el('a', { href: link.url, 'aria-label': link.name, draggable: false }, face, el('span', { class: 'name' }, link.name)),
    el('button', { type: 'button', class: 'edit', 'aria-label': `Edit ${link.name}`, onclick: () => openDialog(link) }, icon('edit', 18)));
  node.dataset.id = link.id;
  node.addEventListener('dragstart', (event) => {
    dragged = link.id;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', link.url);
    node.classList.add('dragging');
  });
  node.addEventListener('dragend', () => {
    dragged = null;
    draw();
  });
  node.addEventListener('dragover', (event) => {
    if (!dragged) return;
    event.preventDefault();
    clearMarks();
    if (dragged !== link.id) node.classList.add(isAfter(event, node) ? 'drop-after' : 'drop-before');
  });
  node.addEventListener('drop', (event) => {
    if (!dragged) return;
    event.preventDefault();
    if (dragged !== link.id) place(dragged, link.group, link.id, isAfter(event, node));
  });
  return node;
}

const clearMarks = () => document.querySelectorAll('.drop-after,.drop-before').forEach((n) => n.classList.remove('drop-after', 'drop-before'));
const isAfter = (event, node) => {
  const box = node.getBoundingClientRect();
  return event.clientX > box.left + box.width / 2;
};

/** Moves a link next to another one, joining its group. */
function place(id, group, besideId, after) {
  const link = links.find((l) => l.id === id);
  links = links.filter((l) => l !== link);
  const at = links.findIndex((l) => l.id === besideId);
  links.splice(at + (after ? 1 : 0), 0, { ...link, group });
  store();
  draw();
}

function draw() {
  const add = el('button', { type: 'button', class: 'add', onclick: () => openDialog(null) }, icon('plus', 26), 'Add link');
  const all = [...groups()].filter(([name, list]) => list.length || name === '');
  $('#links').replaceChildren(...all.map(([name, list], i) => el('section', {},
    name ? el('h2', {}, name) : null,
    el('div', { class: 'links' }, ...list.map(tile), i === all.length - 1 ? add : null))));
  $('#links section:first-child').hidden = all.length > 1 && !all[0][1].length;
}

function openDialog(link) {
  editing = link?.id ?? null;
  picture = undefined;
  $('#link-title').textContent = link ? `Edit ${link.name}` : 'Add link';
  $('#link-url').value = link?.url ?? '';
  $('#link-name').value = link?.name ?? '';
  $('#link-group').value = link?.group ?? '';
  $('#link-picture').value = '';
  $('#link-auto').hidden = !link?.picture;
  $('#link-tools').hidden = !link;
  $('#group-names').replaceChildren(...[...groups().keys()].filter(Boolean).map((value) => el('option', { value })));
  problem('');
  if (link) markMoves();
  $('#link-dialog').showModal();
  $('#link-url').focus();
}

function problem(message) {
  $('#link-problem').textContent = message;
  $('#link-problem').hidden = !message;
}

const siblings = () => {
  const link = links.find((l) => l.id === editing);
  const list = groups().get(link.group);
  return { link, list, at: list.indexOf(link) };
};
function markMoves() {
  const { list, at } = siblings();
  $('#link-earlier').disabled = at === 0;
  $('#link-later').disabled = at === list.length - 1;
}
function move(step) {
  const { link, list, at } = siblings();
  place(link.id, link.group, list[at + step].id, step > 0);
  markMoves();
}

async function submit(event) {
  event.preventDefault();
  const url = webAddress($('#link-url').value);
  if (!url) return problem('Enter a full web address, like instagram.com.');
  const old = links.find((l) => l.id === editing);
  const link = {
    id: old?.id ?? crypto.randomUUID(),
    url,
    name: $('#link-name').value.trim() || nameFor(url),
    group: $('#link-group').value.trim(),
    icon: old && new URL(old.url).origin === new URL(url).origin ? old.icon : '',
    picture: picture ?? old?.picture ?? '',
  };
  links = old ? links.map((l) => (l === old ? link : l)) : [...links, link];
  $('#link-dialog').close();
  await store();
  draw();
  if (!link.icon && !link.picture) await fillIcon(link);
}

async function fillIcon(link) {
  const found = await findIcon(link.url);
  if (!found) return;
  links = links.map((l) => (l.id === link.id && l.url === link.url ? { ...l, icon: found } : l));
  await store();
  if (!dragged) draw();
}

export async function startLinks() {
  links = await load('links', []);
  draw();
  $('#link-form').addEventListener('submit', submit);
  $('#link-cancel').addEventListener('click', () => $('#link-dialog').close());
  $('#link-earlier').addEventListener('click', () => move(-1));
  $('#link-later').addEventListener('click', () => move(1));
  $('#link-remove').addEventListener('click', async () => {
    links = links.filter((l) => l.id !== editing);
    $('#link-dialog').close();
    await store();
    draw();
  });
  $('#link-auto').addEventListener('click', () => {
    picture = '';
    $('#link-picture').value = '';
    $('#link-auto').hidden = true;
  });
  $('#link-picture').addEventListener('change', async (event) => {
    const [file] = event.target.files;
    if (!file) return;
    try {
      picture = await pictureToIcon(file);
      problem('');
    } catch {
      event.target.value = '';
      problem('That file isn’t a picture Chrome can open. Try a PNG or JPG.');
    }
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (!changes.links || dragged) return;
    links = changes.links.newValue ?? [];
    draw();
  });
  // Try again for any link whose picture wasn't found last time.
  for (const link of links.filter((l) => !l.icon && !l.picture)) fillIcon(link);
}

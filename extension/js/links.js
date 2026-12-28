import { $, el, icon } from './dom.js';
import { keepIcon, nameFor, pictureToIcon, searchIcons, siteIcons, webAddress } from './icons.js';
import { load, save } from './store.js';

let links = [];
let dragged = null;
let editing = null; // id of the link in the dialog, or null for a new one
let choice = null; // the icon picked in the dialog: { icon } from the site, or { picture } of their own
let round = 0; // goes up when the dialog opens or searches again, so late answers are ignored
let siteRound = 0;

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
    el('a', { href: link.url, target: '_blank', rel: 'noopener', 'aria-label': link.name, draggable: false }, face, el('span', { class: 'name' }, link.name)),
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
  const add = el('button', { type: 'button', class: links.length ? 'add quiet' : 'add', onclick: () => openDialog(null) }, icon('plus', 26), 'Add link');
  const all = [...groups()].filter(([name, list]) => list.length || name === '');
  $('#links').replaceChildren(...all.map(([name, list], i) => el('section', {},
    name ? el('h2', {}, name) : null,
    el('div', { class: 'links' }, ...list.map(tile), i === all.length - 1 ? add : null))));
  $('#links section:first-child').hidden = all.length > 1 && !all[0][1].length;
}

function openDialog(link) {
  editing = link?.id ?? null;
  choice = null;
  round++;
  $('#link-title').textContent = link ? `Edit ${link.name}` : 'Add link';
  $('#link-url').value = link?.url ?? '';
  $('#link-name').value = link?.name ?? '';
  $('#link-group').value = link?.group ?? '';
  $('#link-picture').value = '';
  $('#icon-words').value = link?.name ?? '';
  $('#icon-found').replaceChildren();
  $('#icon-status').textContent = '';
  $('#link-tools').hidden = !link;
  $('#group-names').replaceChildren(...[...groups().keys()].filter(Boolean).map((value) => el('option', { value })));
  problem('');
  if (link) markMoves();
  showSiteIcons();
  $('#link-dialog').showModal();
  $('#link-dialog').scrollTop = 0;
  $('#link-url').focus();
}

/** One icon to pick. `pick` says what choosing it means for the link. */
function option(src, label, pick, chosen = false) {
  const button = el('button', { type: 'button', class: 'pick', 'aria-label': label, title: label, 'aria-pressed': String(chosen) },
    el('img', { src, alt: '', referrerPolicy: 'no-referrer' }));
  button.firstChild.addEventListener('error', () => button.remove());
  button.addEventListener('click', async () => {
    const now = round;
    try {
      const picked = await pick();
      if (now !== round) return;
      choice = picked;
      press(button);
      problem('');
    } catch (error) {
      console.warn(error);
      if (now === round) problem('That icon didn’t load. Try another one.');
    }
  });
  return button;
}
function press(button) {
  for (const other of document.querySelectorAll('.pick')) other.setAttribute('aria-pressed', String(other === button));
}

/** Fills the first row: the link's own picture, if it has one, then what the site offers. */
async function showSiteIcons() {
  const now = ++siteRound;
  const link = links.find((l) => l.id === editing);
  const url = webAddress($('#link-url').value);
  const same = link && url && new URL(url).origin === new URL(link.url).origin;
  const row = [];
  if (link?.picture) row.push(option(link.picture, 'Your current picture', () => ({ picture: link.picture }), !choice));
  if (same && link.icon) row.push(option(link.icon, 'Icon from the site', () => ({ icon: link.icon }), !choice && !link.picture));
  $('#icon-site').replaceChildren(...row);
  $('#icon-row').hidden = !row.length;
  if (!url) return;
  const found = await siteIcons(url);
  if (now !== siteRound) return;
  const extra = found.filter((src) => !(same && src === link.icon));
  $('#icon-site').append(...extra.map((src, i) => option(src, 'Icon from the site', () => ({ icon: src }), !choice && !row.length && i === 0)));
  $('#icon-row').hidden = !$('#icon-site').children.length;
}

async function search() {
  const words = $('#icon-words').value.trim();
  if (!words) return $('#icon-words').focus();
  const now = ++round;
  const status = $('#icon-status');
  status.textContent = 'Searching…';
  try {
    const found = await searchIcons(words);
    if (now !== round) return;
    $('#icon-found').replaceChildren(...found.map(({ name, src }) => option(src, name, async () => ({ picture: await keepIcon(src) }))));
    status.textContent = found.length ? '' : `No icons found for “${words}”. Try a shorter or more general word.`;
  } catch (error) {
    console.warn(error);
    if (now === round) status.textContent = 'Icon search isn’t answering. Check your connection and try again.';
  }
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
    icon: choice?.icon ?? (old && new URL(old.url).origin === new URL(url).origin ? old.icon : ''),
    picture: choice ? choice.picture ?? '' : old?.picture ?? '',
  };
  links = old ? links.map((l) => (l === old ? link : l)) : [...links, link];
  $('#link-dialog').close();
  await store();
  draw();
  if (!link.icon && !link.picture) await fillIcon(link);
}

async function fillIcon(link) {
  const [found] = await siteIcons(link.url);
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
  $('#link-url').addEventListener('change', showSiteIcons);
  $('#link-name').addEventListener('change', () => ($('#icon-words').value ||= $('#link-name').value.trim()));
  $('#icon-go').addEventListener('click', search);
  $('#icon-words').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault(); // search, rather than save the link
    search();
  });
  $('#link-picture').addEventListener('change', async (event) => {
    const [file] = event.target.files;
    if (!file) return;
    const now = round;
    try {
      const picture = await pictureToIcon(file);
      if (now !== round) return;
      choice = { picture };
      const mine = option(picture, 'Picture from your computer', () => ({ picture }));
      $('#icon-site').prepend(mine);
      $('#icon-row').hidden = false;
      press(mine);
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

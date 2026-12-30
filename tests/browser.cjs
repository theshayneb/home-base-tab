// Drives the real extension in Chromium. Run: node tests/browser.cjs [folder for screenshots]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const shots = process.argv[2];
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const flat = (n) => day(n).replaceAll('-', '');
const FILE = `- [x] water office fern 🔁 every week 📅 ${day(-9)}\n- [ ] water office fern 🔁 every week 📅 ${day(-1)}\n- [ ] return library books 📅 ${day(10)}\n- [x] buy lightbulbs\n- [ ] Email Alex about paint 📅 ${day(8)}\n- [ ] Water the plants #home 📅 ${day(0)}\n- [ ] look up trains in [[France]]\n`;
const ev = (i, s, a, b) => `BEGIN:VEVENT\r\nUID:${i}\r\nSUMMARY:${s}\r\nDTSTART${a}\r\nDTEND${b}\r\nEND:VEVENT\r\n`;
const cal = (body) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body}END:VCALENDAR\r\n`;
const A = cal(ev(1, 'Dentist', `:${flat(1)}T100000`, `:${flat(1)}T110000`) + ev(2, 'Day off <b>x</b>', `;VALUE=DATE:${flat(4)}`, `;VALUE=DATE:${flat(5)}`));
const B = cal(ev(3, 'Dinner with friends', `:${flat(0)}T183000`, `:${flat(0)}T200000`) + ev(4, 'Brunch', `:${flat(5)}T110000`, `:${flat(5)}T120000`));

(async () => {
  const ext = path.resolve(__dirname, '../extension');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-'));
  const context = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, viewport: { width: 1440, height: 1000 }, colorScheme: 'light', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  const errors = [];
  let calendarDown = false, calendarSlow = false;
  const png = fs.readFileSync(path.join(ext, 'icons/128.png'));
  await context.route(/^https?:/, (route) => {
    const url = route.request().url();
    if (url.includes('/ical/') && calendarSlow) return; // never answers
    if (url.includes('/ical/')) return calendarDown ? route.abort() : route.fulfill({ contentType: 'text/calendar', headers: { 'access-control-allow-origin': '*' }, body: url.includes('/a/') ? A : B });
    if (url.includes('api.iconify.design/search')) return route.fulfill({ json: { icons: ['mdi:instagram'] }, headers: { 'access-control-allow-origin': '*' } });
    if (url.includes('api.iconify.design/')) return route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="${url.includes('logos') ? '#e1306c' : 'currentColor'}"/></svg>` });
    if (url.includes('google.com/search')) return route.fulfill({ contentType: 'text/html', body: 'results' });
    if (url.includes('apple-touch-icon') && !url.includes('noicon')) return route.fulfill({ contentType: 'image/png', body: png });
    return route.fulfill({ status: 404, body: '' });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
  await page.goto('chrome://newtab');
  const base = await page.evaluate(() => location.href);
  assert.match(base, /^chrome-extension:.*newtab\.html$/, 'new tab is Home Base');
  const text = (s) => page.locator(s).allInnerTexts();
  const wait = async (check, what) => { for (let i = 0; i < 60; i++) { if (await check()) return; await page.waitForTimeout(100); } assert.fail(`timed out: ${what}`); };
  const shot = (n) => shots && page.screenshot({ path: path.join(shots, `${n}.png`) });

  await page.getByRole('button', { name: 'Choose file' }).waitFor();
  await shot('1-first-run');

  // A real file handle, from the browser's private storage, stands in for the picker's result.
  await page.evaluate(async (body) => {
    const root = await navigator.storage.getDirectory();
    const h = await root.getFileHandle('Tasks & Chores.md', { create: true });
    const w = await h.createWritable(); await w.write(body); await w.close();
    window.showOpenFilePicker = async () => [h];
    h.__proto__.requestPermission ??= async () => 'granted';
  }, FILE);
  const disk = () => page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle('Tasks & Chores.md')).getFile()).text()).catch((e) => { if (/NotFoundError/.test(e.message)) return ''; throw e; });
  await page.getByRole('button', { name: 'Choose file' }).click();
  await wait(async () => (await text('#todo-now .t')).length === 3, 'to-dos');
  assert.deepEqual(await text('#todo-now .t'), ['water office fern', 'Water the plants', 'look up trains in France']);
  assert.equal(await page.locator('#todo-now .when').count(), 0);

  // Check off, undo, repeat, add.
  await page.getByLabel('Water the plants').click();
  await wait(async () => (await disk()).includes('- [x] Water the plants'), 'check saved');
  assert.equal(await disk(), FILE.replace('- [ ] Water', '- [x] Water'));
  await wait(async () => (await text('#todo-now .t')).length === 2, 'finished to-do hidden');
  await shot('6-undo');
  await page.getByRole('button', { name: 'Undo' }).click();
  await wait(async () => (await disk()) === FILE, 'undo saved');
  await page.getByLabel('Water the plants').waitFor();
  assert.ok(await page.locator('#todo-undo').isHidden());
  await page.getByLabel('water office fern').click();
  await wait(async () => (await disk()).includes(`- [ ] water office fern 🔁 every week 📅 ${day(6)}\n- [x] water office fern 🔁 every week 📅 ${day(-1)}`), 'repeat saved');
  await page.fill('#todo-new', 'Call mom'); await page.keyboard.press('Enter');
  await wait(async () => (await disk()).endsWith(`- [ ] Call mom 📅 ${day(0)}\n`), 'add saved');
  await wait(async () => (await page.inputValue('#todo-new')) === '', 'box cleared');
  // An edit made elsewhere shows up by itself.
  await page.evaluate(async () => { const h = await (await navigator.storage.getDirectory()).getFileHandle('Tasks & Chores.md'); const t = await (await h.getFile()).text(); const w = await h.createWritable(); await w.write(t + '- [ ] From Obsidian\n'); await w.close(); });
  await page.getByLabel('From Obsidian').waitFor({ timeout: 8000 });
  await page.click('#todo-more');
  assert.deepEqual(await text('#todo-later .t'), ['water office fern', 'Email Alex about paint', 'return library books']);
  await page.click('#todo-more');

  // Links.
  assert.equal(await page.locator('.add').evaluate((n) => getComputedStyle(n).opacity), '1');
  for (const [url, name] of [['instagram.com', ''], ['https://www.facebook.com/', ''], ['noicon.com', 'Plain'], ['spotify.com', '']]) {
    await page.click('.add'); await page.fill('#link-url', url); await page.fill('#link-name', name); await page.click('#link-form .go');
  }
  await wait(async () => (await page.locator('.tile img').count()) === 3, 'icons');
  const names = () => page.locator('.tile a').evaluateAll((all) => all.map((a) => a.getAttribute('aria-label')));
  assert.deepEqual(await names(), ['Instagram', 'Facebook', 'Plain', 'Spotify']);
  await page.locator('.tile').nth(3).dragTo(page.locator('.tile').nth(0), { targetPosition: { x: 20, y: 60 } });
  await wait(async () => (await names())[0] === 'Spotify', 'drag');
  await page.locator('.tile').nth(1).hover(); await page.getByLabel('Edit Instagram').click();
  await wait(async () => (await page.locator('#icon-site .pick').count()) === 1, 'site icon');
  await page.press('#icon-words', 'Enter');
  await wait(async () => (await page.locator('#icon-found [aria-label=instagram]').count()) >= 2, 'icon search');
  assert.ok(await page.locator('#link-dialog').isVisible());
  await page.locator('#icon-found .pick').first().click();
  await wait(async () => (await page.locator('#icon-found .pick').first().getAttribute('aria-pressed')) === 'true', 'icon picked');
  assert.equal(await page.locator('#icon-found .pick').first().getAttribute('aria-label'), 'instagram');
  await page.fill('#icon-words', 'weather'); await page.click('#icon-go'); await page.locator('#icon-found [aria-label="partly cloudy day"]').waitFor();
  await page.fill('#icon-words', 'Instagram'); await page.click('#icon-go'); await wait(async () => (await page.locator('#icon-found [aria-label="partly cloudy day"]').count()) === 0, 'new search'); await page.locator('#icon-found .pick').first().click();
  await shot('2-dialog');
  await page.fill('#link-group', 'Social'); await page.click('#link-form .go');
  await page.locator('#links h2', { hasText: 'Social' }).waitFor();
  assert.deepEqual(await names(), ['Spotify', 'Facebook', 'Plain', 'Instagram']);
  const own = page.locator('.tile', { has: page.getByLabel('Instagram', { exact: true }) }).locator('img');
  assert.match(await own.getAttribute('src'), /^data:image\/svg/);
  await page.mouse.move(5, 5);
  assert.equal(await page.locator('.add').evaluate((n) => getComputedStyle(n).opacity), '0');
  await context.route('https://www.facebook.com/', (r) => r.fulfill({ contentType: 'text/html', body: 'fb' }));
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByLabel('Facebook', { exact: true }).click()]);
  await tab.waitForURL('https://www.facebook.com/'); assert.equal(await tab.evaluate(() => document.visibilityState), 'visible'); await tab.close();
  await page.click('.add'); await page.fill('#link-url', 'javascript:alert(1)'); await page.click('#link-form .go');
  assert.ok(await page.isVisible('#link-problem')); await page.click('#link-cancel');

  // Settings and calendars.
  await page.getByRole('link', { name: 'Settings' }).click();
  const links = page.getByLabel('Private iCal link');
  await links.nth(0).fill('https://example.com/x.ics'); await links.nth(0).blur();
  await page.getByText('That isn’t a Google iCal link').waitFor();
  await links.nth(0).fill('https://calendar.google.com/calendar/ical/a/private-1/basic.ics'); await links.nth(0).blur();
  await links.nth(1).fill('https://calendar.google.com/calendar/ical/b/private-1/basic.ics'); await links.nth(1).blur();
  await page.waitForTimeout(200); await shot('3-settings');
  await page.click('.back');
  await wait(async () => (await page.locator('.ev').count()) === 4, 'events');
  assert.deepEqual(await text('.ev b'), ['Dinner with friends', 'Dentist', 'Day off <b>x</b>', 'Brunch']);
  assert.deepEqual(await text('.ev span'), ['6:30 PM', '10:00 AM', 'All day', '11:00 AM']);
  await page.waitForTimeout(400); await shot('4-light');
  await page.click('[data-theme-pick=dark]'); await page.reload(); await page.locator('.ev').first().waitFor(); await page.locator('.tile img').first().waitFor(); await page.waitForTimeout(400); await shot('5-dark');
  await page.click('[data-theme-pick=auto]');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
  await page.emulateMedia({ colorScheme: 'dark' }); await wait(async () => (await page.getAttribute('html', 'data-theme')) === 'dark', 'follows Windows'); await page.emulateMedia({ colorScheme: 'light' });

  // Save the setup, lose everything, and bring it back.
  const settings = base.replace('newtab', 'settings');
  await page.goto(settings);
  const pickers = () => page.evaluate(async () => {
    const h = await (await navigator.storage.getDirectory()).getFileHandle('Home Base setup.json', { create: true });
    window.showSaveFilePicker = async () => h; window.showOpenFilePicker = async () => [h];
  });
  const kept = () => page.evaluate(async () => { const { links, calendars } = await chrome.storage.local.get(['links', 'calendars']); return JSON.stringify([links, calendars].map((l) => l.map(({ id, ...rest }) => Object.entries(rest).sort()))); });
  const before = await kept();
  await pickers(); await page.click('#setup-save'); await page.getByText('Saved as Home Base setup.json').waitFor(); await shot('9-setup-saved');
  await page.click('#setup-open'); await page.getByText('This replaces the 4 links and 2 connected calendars').waitFor(); await shot('9-setup-ask');
  await page.click('#setup-cancel'); assert.ok(await page.locator('#setup-sure').isHidden());
  await page.evaluate(() => chrome.storage.local.remove(['links', 'calendars', 'events'])); await page.reload(); await pickers();
  await page.click('#setup-open'); await page.getByText('Done. 4 links and 2 calendars').waitFor();
  assert.equal(await kept(), before);
  assert.match(await page.getByLabel('Private iCal link').first().inputValue(), /private-1/);
  await page.evaluate(async () => { const h = await (await navigator.storage.getDirectory()).getFileHandle('Home Base setup.json'); const w = await h.createWritable(); await w.write('{"a":1}'); await w.close(); });
  await page.click('#setup-open'); await page.getByText('isn’t a Home Base setup file').waitFor(); assert.equal(await kept(), before);
  await page.click('.back'); await wait(async () => (await page.locator('.ev').count()) === 4, 'events after setup'); assert.equal(await page.locator('.tile').count(), 4);

  // Leaving mid-download is not a failure.
  const stale = () => page.evaluate(async () => { const { events } = await chrome.storage.local.get('events'); for (const k in events) events[k].at = 1; await chrome.storage.local.set({ events }); });
  const complaints = []; page.on('console', (m) => ['warning', 'error'].includes(m.type()) && /did not update/.test(m.text()) && complaints.push(m.text()));
  await stale(); calendarSlow = true; const asked = page.waitForRequest(/ical/); await page.reload(); await asked;
  await page.goto('https://www.google.com/search?q=away'); calendarSlow = false;
  await page.goto(settings);
  assert.ok(await page.evaluate(async () => Object.values((await chrome.storage.local.get('events')).events).every((e) => !e.failed)), 'no failure saved');
  assert.deepEqual(complaints, []);
  await page.goto(base); await wait(async () => page.evaluate(async () => Object.values((await chrome.storage.local.get('events')).events).every((e) => e.at > 1)), 'updates on return');

  // Google unreachable: keep the last events and say so.
  calendarDown = true;
  await page.evaluate(async () => { const { events } = await chrome.storage.local.get('events'); for (const k in events) events[k].at = 1; await chrome.storage.local.set({ events }); });
  await page.reload(); await page.getByText('couldn’t update').waitFor();
  assert.equal(await page.locator('.ev').count(), 4);

  // Boxes end level with the last row of links, whatever they hold.
  const level = async (count, many) => {
    await page.evaluate(async ({ count, many }) => {
      const at = new Date(); at.setHours(12, 0, 0, 0);
      const list = Array.from({ length: count }, (_, i) => ({ id: `l${i}`, name: `Link ${i}`, url: `https://example.com/${i}`, group: '' }));
      await chrome.storage.local.set({ links: list });
      const h = await (await navigator.storage.getDirectory()).getFileHandle('Tasks & Chores.md');
      const w = await h.createWritable(); await w.write(Array.from({ length: many }, (_, i) => `- [ ] Chore ${i}\n`).join('') + '- [ ] Much later 📅 2099-01-01\n'); await w.close();
      const { events } = await chrome.storage.local.get('events');
      for (const k in events) { events[k].at = 1; }
      await chrome.storage.local.set({ events });
    }, { count, many });
    await page.reload(); await page.getByLabel(`Chore ${many - 1}`, { exact: true }).waitFor({ state: 'attached' }); await page.waitForTimeout(400);
    return page.evaluate(() => {
      const end = (n) => n.getBoundingClientRect().bottom;
      const [todo, week] = document.querySelectorAll('.boxes>section');
      const list = document.querySelector('#todo-lists');
      const page = document.querySelector('.page');
      return { off: Math.abs(end([...document.querySelectorAll('.tile')].at(-1)) - end(week)), form: end(document.querySelector('#todo-more')) <= end(todo), scrolls: list.scrollHeight > list.clientHeight, below: document.documentElement.scrollHeight - Math.max(innerHeight, Math.ceil(end(page) + scrollY)), gap: week.getBoundingClientRect().top - end(todo) };
    });
  };
  for (const [count, many] of [[12, 30], [12, 1], [11, 30], [9, 2]]) {
    const got = await level(count, many);
    assert.ok(got.off < 1.5 && got.form && got.below <= 0 && Math.abs(got.gap - 18) < 1.5, `level ${count}/${many} ${JSON.stringify(got)}`);
    assert.equal(got.scrolls, many === 30);
    await shot(`7-level-${count}-${many}`);
  }
  await level(12, 30);
  await page.hover('.tile:nth-child(10)'); await wait(async () => (await page.locator('.add').evaluate((n) => getComputedStyle(n).opacity)) === '1', 'add shows'); await shot('8-add');
  await page.click('#todo-more'); assert.ok(await page.getByLabel('Much later').isVisible()); await page.click('#todo-more');
  await page.fill('#todo-new', 'Newest'); await page.keyboard.press('Enter'); await page.getByLabel('Newest').waitFor(); await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => { const box = document.querySelector('#todo-lists').getBoundingClientRect(); const last = document.querySelector('#todo-now li:last-child').getBoundingClientRect(); return last.bottom <= box.bottom + 1 && last.top >= box.top - 1; }), 'new to-do in view');

  await page.setViewportSize({ width: 700, height: 1000 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a narrow window');
  await page.fill('[name=q]', 'teal paint'); const [results] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('Enter')]); await results.waitForURL(/google\.com\/search\?q=teal\+paint/); assert.match(page.url(), /newtab/);
  assert.deepEqual(errors.filter((e) => !/ERR_FAILED/.test(e)), []);
  await context.close(); fs.rmSync(profile, { recursive: true });
  console.log('browser checks passed');
})().catch((e) => { console.error(e); process.exit(1); });

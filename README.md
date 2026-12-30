# Home Base

A calm new tab for desktop Chrome: the time and date, Google search, to-dos from an Obsidian file, the next 7 days from Google Calendar, and favorite links.

## Install

1. Put this folder somewhere permanent on your computer, such as `Documents\home-base-tab`.
2. In Chrome, go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `extension` folder inside this one.
5. Open a new tab. If Chrome asks, choose **Keep it**.

## Update

1. Replace the files in the same folder with the new ones.
2. In `chrome://extensions`, click the round arrow on Home Base.

Don't click **Remove**: that also deletes your saved links and calendars.

## Use on another computer

1. On the first computer, open Settings and click **Save my setup**. Save the file somewhere private that both computers can reach, such as OneDrive.
2. Install Home Base on the other computer.
3. Open its Settings, click **Open a saved setup** and choose the file.
4. Choose the to-do file there too. Chrome doesn't let that choice move between computers.

The setup file contains private calendar links. Don't share it or add it to this repository.

## How to-dos work

- Shows unfinished to-dos that are overdue, due today or undated. Later dates are behind a link.
- `#tags` are hidden here but stay in your file.
- Checking one off changes only that line. A `✅` date is added only if the file already uses them.
- Repeating to-dos (`🔁`) get their next copy just above, as the Obsidian Tasks plugin does.
- New to-dos go at the bottom with today's date (`📅`).

## Privacy

Links, settings and calendar addresses stay on this computer, unless you save a setup file. To find icons, Home Base asks each linked site, and sends the site's address to Google's icon service. The color icons in icon search are packed in. The black ones come from [Iconify](https://iconify.design), which receives only the search words.

## Development

There is no build step. `npm test` checks the to-do and calendar logic. `node tests/browser.cjs` runs the extension in Chromium (needs Playwright).

Includes [rrule](https://github.com/jkbrzt/rrule), [ical.js](https://github.com/kewisch/ical.js) and the [Figtree](https://github.com/erikdkennedy/figtree) font. Their licenses are beside the files. Icon library credits are in `extension/icons/library/CREDITS.md`.

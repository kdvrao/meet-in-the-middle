# Meet in the Middle (static version, no accounts)

A small web app for planning trips between people in different cities. No server, no database, no build step.

## Files
- `index.html`: the page, its styles and the screen code (anything that touches the page or storage).
- `js/land.js`: map outline data (world land). One very long line, so do not open it in an editor. Map data: Natural Earth, public domain.
- `js/data.js`: the old city table and the sample trip.
- `js/airports.js`: the airport list, one airport per line. To add an airport, add a line (the header of the file says how).
- `js/core.js`: the plain logic with no page code (cleaning data, dates, times, share links, pasted bookings).
- `test/`: the tests. `test/fixtures/` holds made-up trips used to check nothing changes.
- `_headers`: security and no-search-engine settings, only used by some hosts (see below).

The page loads the js files with a version, such as `js/core.js?v=2`. Browsers and GitHub Pages keep files for a while, so raise the number on all the script tags whenever a js file changes in a release. If a js file fails to load, the page says so instead of staying blank, and it saves nothing.

## What it does
- Trips are saved in the visitor's own browser (localStorage). Nothing is uploaded anywhere.
- "Share" makes a link that contains the trip itself. Whoever opens it sees the trip and can "Save a copy" to their own browser. Later changes need a new link.
- The page is marked `noindex` (a meta tag in the page), so search engines will skip it. Remove the `robots` meta tag in `index.html` when you are ready to launch.

## Try it locally
Run `python3 -m http.server` in this folder and visit http://localhost:8000. Opening `index.html` straight from the disk may not load the js files in every browser.

## Run the tests
You need Node.js. No packages to install. Run `npm test`, or one file with `node --test test/golden.test.js`.

## Hosting
The live site is on GitHub Pages, served from the `main` branch. Any change on `main` is published.
- GitHub Pages ignores the `_headers` file. The Content-Security-Policy that matters there is the one in the page itself (the `<meta http-equiv="Content-Security-Policy">` tag in `index.html`). A test checks that it matches `_headers`.
- `_headers` only matters on hosts that read it, such as Cloudflare Pages or Netlify. There it adds the real header, the no-referrer rule and `X-Robots-Tag`. Upload the whole folder (including `js/`) to such a host.

## Limits to know about
- "Back up trips" on the home screen saves every trip, with fares, booking codes and notes, to a file you keep private. "Restore from a file" adds those trips back and never replaces any.
- "Calendar file" downloads flights and events as an .ics file, without fares, booking codes, notes or links. It does not update by itself.
- Clearing browser data deletes saved trips. A share link is not a backup: only a link made with the details switch on keeps every detail.
- Trips do not sync between devices or between partners. Each person has their own copy.
- Share links get longer with more flights. Around 40 flights they may be too long for some chat apps.
- Accounts, live sync and saved links need a backend, which this version does not have.

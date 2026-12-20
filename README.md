# Meet in the Middle (static version, no accounts)

One folder, three files: `index.html` (the whole app), `_headers` (security and no-search-engine settings), this README. No server, no database, no build step.

- Trips are saved in the visitor's own browser (localStorage). Nothing is uploaded anywhere.
- "Share" makes a link that contains the trip itself. Whoever opens it sees the trip and can "Save a copy" to their own browser. Later changes need a new link.
- The page is marked `noindex` (meta tag plus header), so search engines will skip it. Remove the `robots` meta tag in `index.html` and the `X-Robots-Tag` line in `_headers` when you are ready to launch.

## Try it locally
Open `index.html` in a browser, or run `python3 -m http.server` in this folder and visit http://localhost:8000.

## Host it free on Cloudflare Pages
Option A: in the Cloudflare dashboard, create a Pages project with "Direct upload" and drag this folder in.
Option B: from this folder run `npx wrangler pages deploy . --project-name meet-in-the-middle`.
You get a `https://meet-in-the-middle.pages.dev` address. Any other static host (Netlify, GitHub Pages, Vercel) works the same way: upload the folder.

## Keep it private until launch
1. Do not share the address. It is not indexed, but it is not secret either.
2. For a real lock, put Cloudflare Access (Zero Trust) in front of the site and allow only specific email addresses. The free plan covers up to 50 users.

## Limits to know about
- Clearing browser data deletes saved trips. Share links double as backups.
- Trips do not sync between devices or between partners. Each person has their own copy.
- Share links get longer with more flights. Around 40 flights they may be too long for some chat apps.
- Accounts, live sync and saved links need a backend. The earlier Go project (meet-in-the-middle.zip) has that.

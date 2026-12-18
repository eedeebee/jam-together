# Jam Together

Reusable private party coordination app for music gatherings. Mobile-first static UI (native JavaScript modules), Cloudflare Workers JSON API and a SQLite-backed Durable Object per party. No framework or third-party runtime dependencies.

## Features

- RSVP/profile and instruments; non-musicians welcome.
- Suggest songs with artist, key, notes and chart/recording link.
- Vote once per guest device; sign up for parts by song.
- Equipment contributions and optional food/drinks contributions.
- WhatsApp group is the primary chat; legacy in-app chat API is retained.
- Account-free private invite URLs; optional WhatsApp group link.
- Ask JamBot: Workers AI answers questions and proposes changes, with guest confirmation before writing.

Event-specific information is supplied with the PARTY_DETAILS JSON runtime secret. The home address and WhatsApp invite are separate runtime secrets; none are checked in. Set PARTY_DETAILS to a JSON object with id (stable identifier), title, date, time, location, hosts, genres (array), theme (default or fillmore), headline, year, seasonal (boolean, enables holiday illustrations), potluck (boolean, shows contribution CTA), music, guestNote, pool and menu fields. Changing id selects a different Durable Object; keep the same id for the same party.

## Run locally

Requires Node 22.13+ and npm.

    npm ci
    cp .dev.vars.example .dev.vars
    # Set PARTY_CODE to a local test code
    npm run dev
    npm test

Local Durable Object storage lives in .wrangler (ignored). The Party class initializes its own embedded SQLite schema. No separate D1 database is required.

## Deploy on your own Cloudflare account

1. Log in: `npx wrangler login`.
2. Deploy the Worker: `npm run deploy`. Wrangler creates the SQLite-backed Party Durable Object namespace using the v1 migration.
3. Set the required access secret: `npx wrangler secret put PARTY_CODE`. Use a long random code (e.g. `openssl rand -hex 16`).
4. Optional: `npx wrangler secret put PARTY_DETAILS`, `npx wrangler secret put PARTY_ADDRESS` and `npx wrangler secret put WHATSAPP_URL`.
5. Open the Worker URL and verify unauthorized API requests return 401. Share the private URL with a fragment: `https://YOUR-APP.workers.dev/#invite=YOUR_RANDOM_PARTY_CODE`. The browser reads and removes it and stores the code in session storage. Guests can browse before entering a name.

For Git-based deploys, connect your **personal** GitHub repo in Cloudflare Workers & Pages > Create > Import a repository. Select jam-together, use `npm run deploy` as deploy command, and configure the Worker secrets before sharing the first production deploy. The GitHub Actions workflow runs tests; deployments are intentionally not automated until your Cloudflare setup is configured.

UI uses the shared access code on every API request, and a per-browser random guest token (SHA-256 hashed for the database identity). Do not reuse a sensitive password as the party code. Guest data is visible only to holders of the code; guests in the group can copy the code. Guest identity is device/browser-specific, not account-based; clearing storage loses ownership of contributions or RSVPs. No admin moderation UI or rate limiting yet; for a public/untrusted event add proper authentication, moderation and abuse controls. Lists refresh every 30 seconds while the tab is visible. JamBot sends a limited set of party names, RSVP, songs, gear and food to Workers AI; it excludes secrets and chat. AI calls are capped at 80/day per app and may fail sooner if the account exhausts its free AI allocation. The page does not expose the address before authentication.

## Project layout

- public/: HTML, CSS, browser client
- src/worker.js: Worker and Party Durable Object RPC routing
- src/api.js: authenticated API routes
- src/party-store.js: SQLite storage adapter
- src/schema.js: embedded, idempotent SQLite schema
- test/: API integration tests against SQLite
- wrangler.jsonc: Worker, static asset and database configuration

## GitHub

Create an empty public or private repository under your personal account, then from this directory:

    git remote add origin https://github.com/YOUR_PERSONAL_USERNAME/jam-together.git
    git push -u origin main

Never commit .dev.vars, Cloudflare tokens or access codes.

### Event photo gallery

Guests view the gallery only through the invitation-protected API. Photos are stored as BLOBs in the party's Durable Object, not in source control or public static assets. Set a distinct, randomly generated `GALLERY_ADMIN_CODE` Worker secret to enable host uploads. Open the gallery's Host tools, enter the code and select one or more JPEG, PNG or WebP images (1.5 MB each; 100 photos maximum). Exact duplicate files are rejected from storage without adding duplicate slides.

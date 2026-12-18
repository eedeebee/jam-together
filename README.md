# Jam Together

A private party coordination app for a New Year's jam, January 2, 2027, noon–4 PM. Mobile-first static UI (native JavaScript modules), Cloudflare Workers JSON API, and D1. No framework or third-party runtime dependencies.

## Features

- RSVP/profile and instruments; non-musicians welcome.
- Suggest songs with artist, key, notes and chart/recording link.
- Vote once per guest device; sign up for parts by song.
- Equipment contributions and optional food/drinks contributions.
- Group chat (8-second polling, last 100 messages).
- An optional link to an existing WhatsApp group.

The tentative host menu is Vietnamese-inspired chicken salad and vegetarian tofu salad; change copy in public/app.js. The home address and WhatsApp invite are runtime secrets, not checked in.

## Run locally

Requires Node 22.13+ and npm.

    npm ci
    cp .dev.vars.example .dev.vars
    # Set PARTY_CODE to a local test code
    npm run db:local
    npm run dev
    npm test

Local D1 state lives in .wrangler (ignored). Use the development URL Wrangler prints. The checked-in database ID is a placeholder for local dev.

## Deploy on your own Cloudflare account

1. Log in: `npx wrangler login`.
2. Create database: `npx wrangler d1 create jam-together`. Copy its actual UUID into the existing D1 binding in wrangler.jsonc. Commit this non-secret configuration change.
3. Apply migration: `npm run db:remote`.
4. Set required access secret: `npx wrangler secret put PARTY_CODE`. Use a long randomly generated code (e.g. `openssl rand -hex 16`), and share separately with guests.
5. Optional: `npx wrangler secret put PARTY_ADDRESS` and `npx wrangler secret put WHATSAPP_URL` (use the actual group invite URL).
6. `npm run deploy`. Open the printed workers.dev URL and verify unauthorized API requests return 401; then enter the code and create a profile.

For Git-based deploys, connect your **personal** GitHub repo in Cloudflare Workers & Pages > Create > Import a repository. Select jam-together, use `npm run deploy` as deploy command, and set up the D1 database and secrets before the first successful production deploy. The GitHub Actions workflow runs tests; deployments are intentionally not automated until your Cloudflare setup is configured.

UI uses the shared access code on every API request, and a per-browser random guest token (SHA-256 hashed for the database identity). Do not reuse a sensitive password as the party code. Guest data is visible only to holders of the code; guests in the group can copy the code. Guest identity is device/browser-specific, not account-based; clearing storage loses ownership of contributions or RSVPs. No admin moderation UI or rate limiting yet; for a public/untrusted event add proper authentication, moderation and abuse controls. Chat is near-real-time polling rather than WebSockets. The page does not expose the address before authentication.

## Project layout

- public/: HTML, CSS, browser client
- src/worker.js: authenticated JSON routes and D1 prepared statements
- migrations/: versioned database schema
- test/: API integration tests against SQLite
- wrangler.jsonc: Worker, static asset and database configuration

## GitHub

Create an empty private repository under your personal account, then from this directory:

    git remote add origin https://github.com/YOUR_PERSONAL_USERNAME/jam-together.git
    git push -u origin main

Never commit .dev.vars, Cloudflare tokens or access codes.

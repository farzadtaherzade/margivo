# Margivo

## Native app

[Download Margivo v0.1.0-alpha.2](https://github.com/farzadtaherzade/margivo/releases/tag/v0.1.0-alpha.2) for Windows x64, Linux x64 and Android ARM64. The native app uses the Readest reader and can sync directly to a private GitHub repository. See [installation and testing](ALPHA.md).

## Browser edition

A self-hosted PDF library for desktop and mobile browsers. Organize books, resume reading, keep bookmarks and highlights, and browse your catalog in Readest through OPDS.

## Quick start

Install Git and Node.js 24.2 or newer. Run these commands in PowerShell or a terminal.

    git clone --branch review/reader https://github.com/farzadtaherzade/margivo.git
    cd margivo
    npm ci
    npm run build
    npm start

Open [Margivo](http://127.0.0.1:8787) and sign in as **reader** with the temporary password printed in the terminal. Keep the terminal open while reading.

For phone and desktop access, connect both devices to the same private HTTPS installation. The local loopback address works only on the computer running the server. Use a separate private repository for backups or optional scheduled sync. See [Self-hosting](SELFHOST.md) for owner sign-in, HTTPS and sync setup. Never commit your library to this public code repository.

See [the development guide](DEVELOPMENT.md) for the application structure, test commands and roadmap.

## Run

Portable bundle: extract the entire folder and run Start.cmd on Windows, or run `node server/app.mjs` from the extracted folder. Keep the terminal open. Visit http://127.0.0.1:8787 and log in as reader with the generated password printed in the terminal. The temporary password changes on restart. The library stays in data/margivo.sqlite.

Source bundle: run `npm ci`, `npm run check`, `npm test`, `npm run build` and `npm start`. Run `npm run portable` to recreate the portable distribution. The server and client share an origin. Opening dist/index.html directly will not work.

Try four sample books from Home, then choose Import selected. The samples are original short PDFs. Book covers open Readest options. Choose Preview in Margivo for the built-in viewer. The info button below a cover opens its metadata. Use Select for batch changes. Ctrl/Cmd K searches books and sections. Edit a book to assign its folder, collection or comma-separated tags. Queue supports dragging and up/down controls. Customize on Home changes widget order and visibility. Archive hides a book without erasing its data. A duplicate in Archive can be restored there.

## Local and offline behavior

The live store is SQLite. The app reloads the catalog on focus and on manual refresh. Bookmark and rectangular highlight edits share a revision with page position. When two devices conflict, select which copy to keep. Offline drafts are retried while the book is open. If you closed it while offline, reopen that PDF after reconnecting. Pages are measured by current position, not unique pages read.

Save offline from book details on a trusted device. Wait for confirmation and let the initial asset cache finish. Reload this same origin to use the offline shelf. The browser caches plain PDF bytes and metadata, accessible without a new server login while disconnected. Clear offline copies in Settings and clear site data to remove local drafts. Offline mode supports reading cached titles, not uploading or editing the hosted library. The activity panel counts page turns and visible reading time in 30-second intervals online. It does not import Readest statistics.

## Deploy privately

Choose one live installation for all devices. Set MARGIVO_PASSWORD to a long random ASCII password of at least 16 characters, with no colon. Use HTTPS for network access. Set HOST to 0.0.0.0 only behind a private, trusted proxy. Do not expose a plain HTTP listener to the internet. Use the same host header as the public URL. PORT defaults to 8787. PDF uploads use 1 MiB chunks and accept unlocked PDFs through 100 MiB. The browser loads each document into memory. The database holds the file bytes too.

Docker option: set MARGIVO_PASSWORD in the environment and run `docker compose up --build`. The included Compose file publishes only on loopback and stores the library in a volume. Back up your volume. Docker and the Worker adapter were not exercised in the build environment.

Experimental Cloudflare option, from source: build the frontend, create D1 with `npx wrangler d1 create margivo`, insert the returned database id into wrangler.jsonc, and apply `npx wrangler d1 execute margivo --remote --file=schema.sql`. Configure MARGIVO_PASSWORD as a Worker secret, then deploy using Wrangler. Optional GitHub settings also belong in Worker secrets. Test small files first. D1 storage, Worker CPU and subrequest limits may restrict PDF size and archive operations. Use Node for the tested path.

## Readest

Readest is the primary reading app. Select a cover and download the PDF, then import it from the + menu in Readest. On supported browsers, choose Prepare PDF for sharing, then Share PDF and select Readest if available. If already imported, resume in Readest. Margivo cannot launch a particular installed app automatically.

For the entire library, choose Set up the Readest catalog. Run Check catalog in Settings, then copy the OPDS URL. From another device use the actual HTTPS server URL ending in /opds. In Readest, add it as a catalog using reader and the server password. This version uses the owner password for OPDS, so use only a trusted client. The feed provides files and covers. Automatic Readest progress, notes, direct launch and activity import remain outside this build.

## Optional private GitHub archive

Keep code and data in different repositories. Create a dedicated private repository with an initial README commit. Set MARGIVO_REPO to owner/repository and MARGIVO_TOKEN to a token scoped to that repository with Contents read/write. Keep both server-side, restart and choose Settings → Back up now. No upload starts just by configuring credentials. Existing files under the reserved margivo/ path for each book are updated. The app checks repository visibility and updates the default branch without force. A failed operation stays pending. Avoid concurrent archive writers. Large libraries make Git history grow.

Each book has a book.json and numbered binary parts. A backup includes the PDF, cover, metadata, reading state and activity. Theme and dashboard settings are excluded. Archiving in the UI is reversible and does not erase Git history. Do not switch backup destinations for an existing database without a full re-export. Keep separate SQLite backups using SQLite's backup tools.

To recover, clone your trusted private archive. From the app folder run `node server/restore.mjs /path/to/clone recovered.sqlite`. Use a new destination. Verify the command completed, then test the recovered database in a separate clean installation as data/margivo.sqlite. Never replace a live database. File contents are checked against SHA-256 ids.

## Current boundaries

Google and GitHub login and scheduled sync require the Node server. The Worker keeps password login and manual backup. Passkeys, external metadata providers and saved smart filters are not included. Each PDF has a single collection and folder. Samples and archived titles count toward storage. An interrupted upload may leave staged chunks. This is a private early release. Test a restore before trusting it with your only copy.

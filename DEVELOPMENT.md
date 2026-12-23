# Developing Margivo

## Project map

- src/main.tsx contains the library, import, book details and settings screens.
- src/Reader.tsx renders PDFs and handles reading interactions.
- src/data.ts manages client data. public/sw.js supports offline access.
- server/app.mjs starts the local server. server/api.mjs implements library and reading endpoints.
- server/sqlite.mjs and schema.sql define the local persistence layer.
- server/github.mjs and server/restore.mjs handle private archives and recovery.
- tests/api.mjs covers access control, uploads, concurrent updates and mocked GitHub backup and restore.

## Verify a change

Run npm ci after cloning or changing dependencies. Run npm run check, npm test and npm run build before starting the server with npm start. Rebuild after changing the frontend.

Import the four sample PDFs from Home. Check that the cover offers a PDF download for Readest, Preview in Margivo opens the local reader and that the information button opens book details. Change the page, add a bookmark and reload to verify persistence. Repeat on a narrow phone viewport. Test backups with disposable data in a separate private repository.

## Product direction

Keep the interface in English. Prioritize library organization, collections and reading progress. Keep book details easy to discover on touch screens. Preserve a clear distinction between the public application source and each owner's private library.

The current release uses one server per library and password authentication. Google and GitHub sign-in and automatic cross-device Git synchronization remain future work. Discuss interaction changes using desktop and mobile sketches before implementing them.

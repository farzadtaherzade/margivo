# Margivo Lite

Download Margivo-Lite.html and open it in a recent desktop Chrome browser. The single file includes PDF.js and works offline. This is a separate browser edition. It does not install or update the native Readest app.

Use Import PDF to add a PDF of up to 100 MiB. Keep a backup of your originals. Books, bookmarks and reading position live in browser storage. Clearing site data, moving the HTML file or changing browsers may make your library unavailable. Mobile file handling varies. Large or complex PDFs may render slowly.

Optional manual sync uses a dedicated private GitHub repository initialized with a README and a fine-grained token with Contents read/write limited to that repository. Sync sends all PDFs and reading data without application-level encryption. Limit 48 MiB per synced PDF. The latest timestamp wins per book. Use a separate test library. Lite stores data under Margivo/Readest/lite/ and cannot exchange reading state with the full edition. Live GitHub sync has not been verified.

To rebuild, use Node 24, run `npm ci` and then `node lite/build.mjs`. The output is dist/lite/Margivo-Lite.html. The build rejects files above 6,245,886 bytes.

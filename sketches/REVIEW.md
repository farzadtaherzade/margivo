# Margivo release design

Review the app with four sample PDFs on a phone and a desktop. The existing screens remain the starting point. Open library.html for the original shelf study. Its direct cover link predates the Readest decision. Use the review branch for the interactive reader and catalog changes.

| Screen | Desktop | Phone | Acceptance check |
| --- | --- | --- | --- |
| Home | Resume the latest title above activity and recent imports | Keep the current cover and resume action visible first | Readest options open and the preview retains its own saved page |
| Library | Filter the cover grid by status, collection and search together | Two columns with visible information buttons | Clearing filters recovers missing results |
| Book details | Side panel with progress, metadata, offline copy and organization | Bottom sheet with a reachable reading action | Closing restores the shelf position |
| Import | Review selected PDFs and duplicates before saving | Show file names, progress and recoverable errors | Duplicate imports preserve progress |
| Favorites | Reuse the shelf and remove the star in place | Offer a visible favorite control in details | Removing a favorite keeps the book |
| Queue | Drag or use move controls | Provide up and down buttons | Order survives a refresh |
| Archive | Separate archived titles with a restore action | Keep restore visible in book details | Restore retains the reading state |
| Reader | Let the PDF fill the viewport with a searchable navigation panel | Keep the page controls reachable and open a bounded panel | Search, jump, bookmark, close and resume |
| Marks | List saved pages and highlights with page numbers | Jump and dismiss in one tap | Marks stay aligned after zooming |
| Settings | Group appearance, offline storage, Readest and backups | Stack controls with copyable catalog URL | Distinguish current device from network address |
| Readest | Check the catalog before importing in the installed app | Explain the iOS catalog label and HTTPS address | Download a PDF and confirm the title and cover |

## Release boundary

The public repository contains code and four sample documents. Each owner deploys a private instance with persistent storage. The built-in reader saves page position to that instance. Readest maintains its own reading state after OPDS import. The separate private GitHub archive supports manual backup or scheduled sync on Node.

Before deploying, choose a private HTTPS hostname, configure owner credentials, test a restore outside the live database, and confirm the installed Readest client can download a sample. Do not expose a developer session or use the public source repository as book storage.

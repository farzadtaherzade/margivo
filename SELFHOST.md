# Self-hosting Margivo

Run one Node instance with persistent SQLite storage for your phone and desktop. The app code can be public. Never store your PDF library or secrets in the code repository.

## First launch

1. Install Docker with Compose. Create a local .env beside compose.yaml. It is ignored by Git and excluded from the Docker context.
2. Set MARGIVO_PASSWORD to a random ASCII password of at least 16 characters, without colons. Generate one with the command below. Keep this password for the Readest catalog.
3. Start the server and check its health.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Open http://127.0.0.1:8787 and log in as reader. The library volume persists across rebuilds. Keep independent SQLite backups. Do not remove the volume when updating.

For a Node-only installation, use Node 24.2 or newer. Run npm ci, npm run check, npm test and npm run build, then node --env-file=.env server/app.mjs. Keep the same data directory across restarts. The Cloudflare Worker does not run the Node scheduler or OAuth sessions.

## Private HTTPS access

Keep the backend on loopback. Configure your HTTPS reverse proxy to preserve Host and Origin. Allow access only from your trusted network or VPN. Use a hostname you control with working DNS and a trusted certificate. A minimal Caddy site block looks like this.

```
books.example.org {
    reverse_proxy 127.0.0.1:8787
}
```

Replace the example host throughout. Test /healthz and /opds through the proxy. The health endpoint only confirms the process responds. In Readest add https://books.example.org/opds as an online catalog using reader and MARGIVO_PASSWORD. Verify the feed, cover and PDF download. Readest keeps its own progress and annotations.

## Optional owner login

Choose one or both providers. Register a web application with each provider and enter the exact callback URL. Set the following values in .env, omitting unused provider groups. Replace every placeholder before enabling.

```dotenv
MARGIVO_ORIGIN=https://books.example.org
MARGIVO_GITHUB_CLIENT_ID=replace-me
MARGIVO_GITHUB_CLIENT_SECRET=replace-me
MARGIVO_GITHUB_OWNER=12345678
MARGIVO_GOOGLE_CLIENT_ID=replace-me
MARGIVO_GOOGLE_CLIENT_SECRET=replace-me
MARGIVO_GOOGLE_OWNER=owner@example.org
```

- [GitHub OAuth app](https://github.com/settings/developers) callback https://books.example.org/auth/github/callback. Use the owner's numeric GitHub user ID, not their handle. No repository scope is requested for login.
- [Google web client](https://console.cloud.google.com/auth/clients) redirect URI https://books.example.org/auth/google/callback. Use the verified email of the owner.

Restart after changes. With OAuth enabled the web library requires a matching owner identity. The password still allows catalog, cover and PDF downloads. It cannot authorize web administration. OAuth sign-in tokens are not used for sync. Sessions expire after 12 hours or a restart. Sign out from Settings. For shared devices, remove offline copies and clear site storage separately.

## Optional private GitHub sync

Use a dedicated private repository with an initial README and a fine-grained token limited to that repository with Contents read/write. Only the owner should have write access. Every writer can change the manifests that the server trusts. Use a disposable library for the first test.

```dotenv
MARGIVO_REPO=owner/private-books
MARGIVO_TOKEN=replace-with-a-dedicated-token
MARGIVO_SYNC_MINUTES=15
```

Without an interval, the default is 0 and backup is manual. A value from 5 through 1440 enables immediate sync on startup and repeated sync on that interval. Enabling it uploads existing books, including archived titles. The repository holds unencrypted files, metadata, Margivo preview state and activity in Git history. Do not enable this if the content cannot be stored there. Do not repoint an existing library at another repository.

1. Import a sample. Open Settings and choose Sync now. Confirm the last successful time and check the private repository for a book.json and numbered parts.
2. Connect a second clean test installation to that same archive. Check the sample opens. Change a bookmark on one installation, sync it, then sync the other and refresh. Devices using a single server already share the same database.
3. Remote removal never deletes a local book. Conflicting edits stop that book from being overwritten. Preserve both SQLite databases and the Git history. Compare the copies, choose the authoritative one, then reapply the desired changes on a clean copy of the trusted archive. There is no automatic conflict merge. Existing manual backups should be fully current before enabling sync.
4. If sync fails, check token expiry, private visibility, branch permissions, GitHub limits and archive integrity. A truncated Git tree is rejected. For recovery use the restore procedure in README.md with a new database file. Do not overwrite a live database.

## Release check

Run npm run check, npm test and npm run build. Tests use simulated OAuth and GitHub responses. Check login with the real owner and a rejected account, download a sample in Readest, verify a sync round trip and test a restore before relying on the deployment.

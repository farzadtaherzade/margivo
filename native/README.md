# Margivo native

## Product decision

Build installable Windows, Linux and Android apps. Each device opens its own local database and talks directly to a private GitHub repository. The computer can be off while the phone reads. The existing Node and OPDS application remains a separate working edition during migration.

Use the [Readest v0.12.26 source](https://github.com/readest/readest/tree/v0.12.26) as the starting point for a downstream app. Keep its reader, annotations, format adapters and native file handling together. Extracting only foliate-js would leave the library, native file access, format-specific tools and annotation storage to be rebuilt. Preserve upstream license notices and mark downstream changes. Review redistribution of dependencies, fonts, icons and branding before publishing.

## First use and offline behavior

1. Install Margivo from the public code repository's Releases page. A new user can start with local books before connecting GitHub.
2. Connect a private repository using device authorization. Store credentials in the operating system's credential store. Never ship a client secret or a personal access token in an installer.
3. Fetch the index and cover thumbnails first. Show title, reading position and whether a file is on the device. Opening a remote book downloads and verifies only that file. Keep an explicit Keep offline option and honor it during cache cleanup.
4. Opening a cached book in airplane mode works without sign-in. Queue edits locally. Sync on launch, foreground, reconnect and explicit request. Show unsent edits and conflicts. Eviction removes only clean unpinned local files.
5. Sync original book bytes, collections, metadata, progress, bookmarks, notes, highlights, statistics, themes and preferences. Keep file paths, credentials, device IDs and offline pins local. Preserve divergent edits for review. Avoid commits per page turn and never sync a live SQLite database.

Target the owner's current collection of less than 1 GB. Preserve the actual file format and reader-native location anchors. Verify each supported upstream format with a fixture on each target before claiming parity. Import legacy numbered PDF parts with a checksum check into a separate test library first. Keep the existing private archive untouched until a migration round trip passes.

## Engineering checkpoints

- Baseline the upstream commit and required submodules. Run the identity preparation script below on a clean disposable checkout. It writes a review file only. It does not activate a build or change the upstream checkout.
- Replace upstream update checks, installer hooks, application IDs, icons, cloud endpoints and signing settings across the native projects. Keep GitHub login separate from storage access. Review every upstream build script before enabling CI.
- Implement the GitHub storage adapter and test with two independent devices, one offline. Check a book imported on Windows can be opened on Android with the PC powered off. Reconnect and verify notes, position, appearance and pinned downloads.
- Verify upgrades without replacing the original Readest installation or losing local state.

From the Margivo directory, with a separate upstream checkout next to it:

    node native/prepare.mjs ../Margivo-Native

## Release contract

Publish only tested builds in GitHub Releases. Create a draft prerelease first. Keep the public source repository separate from every user's private books.

| Target | First installer | Verification |
| --- | --- | --- |
| Windows x64 | NSIS .exe | Clean install, upgrade, uninstall and signing status |
| Linux x64 | AppImage | Launch on a clean system and verify local library persistence |
| Android arm64 | Signed .apk | Verify signer, install, upgrade with same key and offline launch |

Include SHA256SUMS, release notes, license notices and corresponding source with pinned submodules and build instructions. Keep signing keys outside Git. Never publish upstream Readest binaries renamed as Margivo. No installer is built by this planning directory.
## Interface decision

Keep the Readest reading surface and its reader preferences intact. Margivo owns Home, Library and app-level Settings. The [interactive preview](../sketches/library.html) runs locally in a browser. Sample PDFs open in the browser. Pinning saves a local preference only and no account is connected.

| Home | Library | Settings |
| --- | --- | --- |
| ![Resume a sample](home.png) | ![Browse the shelf](library.png) | ![Adjust preferences](settings.png) |

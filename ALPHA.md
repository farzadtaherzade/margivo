# Margivo 0.1.0-alpha testing

The review/reader branch holds the standalone Node edition and a native overlay for Readest. The native app uses the upstream reader and local library. Its GitHub transport works directly from the app. It does not need a Margivo server.

## Reproduce the native source

Use a fresh checkout. Run these commands from the Margivo repository on review/reader with Node 24, Git, pnpm 11.1.1 and the Tauri 2 platform prerequisites installed.

```sh
git clone --depth 1 --branch v0.12.26 https://github.com/readest/readest.git ../Margivo-Native
git -C ../Margivo-Native submodule update --init --recursive -- packages apps/readest-app/src-tauri/plugins
node native/apply.mjs ../Margivo-Native
npm ci
node --test tests/native.mjs tests/git-shelf.mjs
node ci/engine-smoke.mjs ../Margivo-Native
cd ../Margivo-Native
pnpm install --frozen-lockfile
pnpm --filter @readest/readest-app setup-vendors
```

For Windows run `pnpm tauri build --bundles nsis`. For Linux and Android see [.github/workflows/native-targets.yml](.github/workflows/native-targets.yml). Installers from these jobs are test artifacts. Android debug keys may change between builds. Do not store your only library in a test install. Review upstream licensing, application icons, signing and updater isolation before redistribution.

## Verify with disposable data

1. Start with a new library. Use Import and pick a sample PDF. Tap its cover to open the existing reader. Add a bookmark and return to the library.
2. Create a separate private GitHub repository initialized with a README. Only connect a repository whose contents and writers you trust. Use a short-lived fine-grained token with Contents read/write limited to that repository.
3. In Margivo Settings enter owner/repository and the token. Select Sync now. This uploads the local library, including reading data and unencrypted book bytes. Check Margivo/Readest/library.json on GitHub. Do not mix the legacy Node archive with this new format.
4. On another clean install, connect the same private repository and select Sync now. Inspect the catalog before downloading. Choose Keep offline or open the cover. Disconnect the network and reopen the saved file. Reconnect and sync on the device where you read, then sync on your other device.
5. The token stays in component memory. You may need to enter it again after opening the reader. Disconnect clears the repository preference and the in-memory credential. Revoke the test token in GitHub when done.

## Known limits

Sync is manual. A device sign-in flow, native keychain storage, automatic background sync, full settings and statistics transfer, remote folder deletion and migration of legacy archives are pending. The first adapter buffers a file in memory and caps uploads at 48 MiB. Test small files first. Keep offline downloads a local copy. No automated eviction policy is enabled.

A rejected branch update leaves the remote branch unchanged by that request. A sync pass can contain several commits. Confirm the remote state before retrying interrupted sync. The automated engine smoke test uses real Readest sync logic with simulated transport and local storage. It does not verify installed clients, GitHub credentials or all document formats.

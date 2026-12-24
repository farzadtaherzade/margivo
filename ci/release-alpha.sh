#!/usr/bin/env bash
set -euo pipefail
tag=v0.1.0-alpha.2
verify_run() {
  local result
  result=$(gh api "repos/$GH_REPO/actions/runs/$1" --jq '[.head_sha,.conclusion,.head_branch] | join(" ")')
  [[ "$result" == "$2 success review/reader" ]]
}
verify_run 51570842278 3a6ddbc8d86c8d1e99b02120bda950f3f9157f2c
verify_run 51570842464 3a6ddbc8d86c8d1e99b02120bda950f3f9157f2c

collect() {
  local -a packages
  gh run download "$1" --name "Margivo-$2" --dir "$2"
  mapfile -t packages < <(find "$2" -type f -name "*.$3")
  printf '%s\n' "${packages[@]}"
  [[ ${#packages[@]} == 1 ]]
  mv "${packages[0]}" "release/Margivo-0.1.0-alpha.2-$4.$3"
}
collect 51570842278 android-test apk android-arm64-debug
collect 51570842278 linux-test AppImage linux-x64
collect 51570842464 Windows-x64-unsigned exe windows-x64-setup
echo "a2e7451490eaf5655e5ce6b6d3993a90ee2394905410748c87071a20edaae76b  release/Margivo-0.1.0-alpha.2-windows-x64-setup.exe" | sha256sum -c -
[[ "$(gh api "repos/$GH_REPO/actions/runs/51626926053" --jq '[.head_sha,.conclusion] | join(" ")')" == "d5f29119070e742062a671f3cb187f4919e9e627 success" ]]
gh run download 51626926053 --name windows-screens --dir screens
for screen in home library settings reader page2; do
  cp "screens/$screen-0.png" "release/$screen.png"
done
cd release
file Margivo*
file *.AppImage | grep -q 'ELF 64-bit.*x86-64'
file *.exe | grep -q PE32
signer=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1)
"$signer" verify --verbose --print-certs ./*.apk
sha256sum Margivo* *.png > SHA256SUMS
cat > notes.md <<'EOF'
This build respects manual reading status, keeps partial progress between 1% and 99%, adds an Abandoned filter and blocks subsequent index writes after a failed transfer. It also gives clearer GitHub errors.

The release tag identifies the second alpha build. The packaged apps still report 0.1.0-alpha. The packages come from [3a6ddbc](https://github.com/farzadtaherzade/margivo/commit/3a6ddbc8d86c8d1e99b02120bda950f3f9157f2c). Windows installation passed on a clean Windows Server 2022 runner. One separate restricted Windows environment reported Illegal System DLL Relocation before setup could start. The Windows build is unsigned. Android uses a temporary debug key, so back up local books before attempting to upgrade.

[Installed Windows test](https://github.com/farzadtaherzade/margivo/actions/runs/51626926053) passed. The test launched Margivo, opened Settings, imported public/samples/0.pdf through the Windows file chooser, opened the PDF from Library and selected the second thumbnail. The reader displayed 2 / 4. The sample title appears as 0 in the sidebar. No personal repository or token was used. All 13 automated tests passed separately. The Readest sync test used simulated storage and transport.

Screenshots from the installed app — [home](https://github.com/farzadtaherzade/margivo/releases/download/v0.1.0-alpha.2/home.png) · [library](https://github.com/farzadtaherzade/margivo/releases/download/v0.1.0-alpha.2/library.png) · [settings](https://github.com/farzadtaherzade/margivo/releases/download/v0.1.0-alpha.2/settings.png) · [reader](https://github.com/farzadtaherzade/margivo/releases/download/v0.1.0-alpha.2/reader.png) · [page2](https://github.com/farzadtaherzade/margivo/releases/download/v0.1.0-alpha.2/page2.png)

Experimental modified build of [Readest v0.12.26](https://github.com/readest/readest/tree/v0.12.26), modified by the Margivo project on 2026-12-24 under AGPL-3.0. Includes the Readest reader, a Margivo library and manual GitHub sync.

Use disposable books and a separate private test repository initialized with a README. Sync uploads the local library and reading data without application-level encryption. Android, Linux and live two-device sync remain untested. Do not rely on this build as your only copy. Use a short-lived fine-grained token scoped to that repository with Contents read/write. Upload limit is 48 MiB per file.

- Windows x64 setup is unsigned.
- Linux x64 users should mark the AppImage executable before opening it.
- Android ARM64 uses a temporary debug signature. Future updates may require uninstalling and losing local data.

Verify downloads against SHA256SUMS. The attached Margivo-0.1.0-alpha.2-source.tar.gz contains the patched Readest tree and the Margivo build scripts. See Margivo/ALPHA.md and the native workflows for clean rebuild instructions.
EOF
[[ "$(gh api "repos/$GH_REPO/git/matching-refs/tags/$tag" --jq 'length')" == 0 ]]
gh release create "$tag" --target "$GITHUB_SHA" --prerelease --title "Margivo $tag" -F notes.md Margivo* *.png SHA256SUMS

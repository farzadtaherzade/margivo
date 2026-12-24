#!/usr/bin/env bash
set -euo pipefail
tag=v0.1.0-alpha
verify_run() {
  local result
  result=$(gh api "repos/$GH_REPO/actions/runs/$1" --jq '[.head_sha,.conclusion,.head_branch] | join(" ")')
  [[ "$result" == "$2 success review/reader" ]]
}
verify_run 51565327230 7ca6730e70a43804f41ffd1d0aabb819ba7f186a
verify_run 51565060299 6c5add6afbefaf4ef7a20002fd030db643e1fbad

collect() {
  local -a packages
  gh run download "$1" --name "Margivo-$2" --dir "$2"
  mapfile -t packages < <(find "$2" -type f -name "*.$3")
  printf '%s\n' "${packages[@]}"
  [[ ${#packages[@]} == 1 ]]
  mv "${packages[0]}" "release/Margivo-0.1.0-alpha-$4.$3"
}
collect 51565327230 android-test apk android-arm64-debug
collect 51565327230 linux-test AppImage linux-x64
collect 51565060299 Windows-x64-unsigned exe windows-x64-setup
cd release
file Margivo*
file *.AppImage | grep -q 'ELF 64-bit.*x86-64'
file *.exe | grep -q PE32
signer=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1)
"$signer" verify --verbose --print-certs ./*.apk
sha256sum Margivo* > SHA256SUMS
cat > notes.md <<'EOF'
Experimental modified build of [Readest v0.12.26](https://github.com/readest/readest/tree/v0.12.26), modified by the Margivo project on 2026-12-24 under AGPL-3.0. Includes the Readest reader, a Margivo library and manual GitHub sync.

Use disposable books and a separate private test repository initialized with a README. Sync uploads the local library and reading data without application-level encryption. Device testing is pending. Do not rely on this build as your only copy. Use a short-lived fine-grained token scoped to that repository with Contents read/write. Upload limit is 48 MiB per file.

- Windows x64 setup is unsigned.
- Linux x64 users should mark the AppImage executable before opening it.
- Android ARM64 uses a temporary debug signature. Future updates may require uninstalling and losing local data.

Verify downloads against SHA256SUMS. The attached Margivo-0.1.0-alpha-source.tar.gz contains the patched Readest tree and the Margivo build scripts. See Margivo/ALPHA.md and the native workflows for clean rebuild instructions.
EOF
[[ "$(gh api "repos/$GH_REPO/git/matching-refs/tags/$tag" --jq 'length')" == 0 ]]
gh release create "$tag" --target "$GITHUB_SHA" --prerelease --title "Margivo $tag" -F notes.md Margivo* SHA256SUMS

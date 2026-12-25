#!/usr/bin/env bash
set -euo pipefail
[[ "$(gh api "repos/$GH_REPO/actions/runs/51642420892" --jq '[.head_sha,.conclusion,.head_branch] | join(" ")')" == "d9c80519ed1522fcc81ff9aa73687af1f4dabada success android/compact" ]]
gh run download 51642420892 --name Margivo-android-test --dir pkg
mv pkg/Margivo-compact-arm64.apk release/Margivo-0.1.2-alpha-android-arm64.apk
cd release
[[ $(stat -c %s Margivo-0.1.2-alpha-android-arm64.apk) == 65313415 ]]
tools=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1 | xargs dirname)
"$tools/apksigner" verify --verbose Margivo-0.1.2-alpha-android-arm64.apk
"$tools/aapt" dump badging Margivo-0.1.2-alpha-android-arm64.apk > manifest.txt
grep -F "package: name='io.github.farzadtaherzade.margivo'" manifest.txt
grep -F "native-code: 'arm64-v8a'" manifest.txt
if grep -q application-debuggable manifest.txt; then exit 1; fi
sha256sum Margivo* > SHA256SUMS
[[ "$(gh api "repos/$GH_REPO/git/matching-refs/tags/v0.1.2-alpha" --jq 'length')" == 0 ]]
gh release create v0.1.2-alpha --target "$GITHUB_SHA" --prerelease --title "Margivo Android ARM64 v0.1.2-alpha" -F ../ANDROID.md Margivo* SHA256SUMS
gh release view v0.1.2-alpha --json assets --jq '.assets[] | [.name,.size]'

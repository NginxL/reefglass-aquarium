#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -d Reefglass.app || ./build.sh
temp_root=${TMPDIR:-/tmp}
run_dir=$(mktemp -d "${temp_root%/}/reefglass-verification.XXXXXX")
echo "Verification captures and tank state: $run_dir"
app="$run_dir/Reefglass Verification.app"
cp -R Reefglass.app "$app"
cp Tests/reef-cover.js Tests/fish-turns.js Tests/fish-edges.js "$run_dir/"
xcrun swiftc -D VERIFY -O -module-cache-path "$run_dir/modules" Apple/Shared/AquariumFiles.swift Mac/main.swift Tests/verify.swift -o "$app/Contents/MacOS/Reefglass"
/usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier studio.reefglass.verification' "$app/Contents/Info.plist"
codesign --force --sign - "$app"
REEF_TEST_DIR="$run_dir" REEF_TEST_PHASE=first "$app/Contents/MacOS/Reefglass"
test -s "$run_dir/expected.json"
REEF_TEST_DIR="$run_dir" REEF_TEST_PHASE=reopen "$app/Contents/MacOS/Reefglass"
test -s "$run_dir/small-window.png"

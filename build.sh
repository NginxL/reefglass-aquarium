#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app="$PWD/Reefglass.app"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
for arch in arm64 x86_64; do
  xcrun swiftc -O -target "${arch}-apple-macos13.0" -module-cache-path "$scratch/modules" Apple/Shared/AquariumFiles.swift Mac/main.swift -o "$scratch/Reefglass-$arch"
done
xcrun lipo -create "$scratch/Reefglass-arm64" "$scratch/Reefglass-x86_64" -output "$app/Contents/MacOS/Reefglass"
cp Mac/Info.plist "$app/Contents/Info.plist"
cp -R Aquarium "$app/Contents/Resources/"
cp Mac/Reefglass.icns "$app/Contents/Resources/Reefglass.icns"
codesign --force --sign - "$app"
echo "Built $app"

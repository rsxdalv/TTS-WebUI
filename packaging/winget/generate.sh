#!/usr/bin/env bash
# Generates the three winget manifest files for a core release.
#
#   generate.sh <version> <tag> <dist-dir> <out-dir>
#   generate.sh 3.0.0 core-v3.0.0 core/dist winget-manifests
#
# <dist-dir> holds tts-webui-windows-amd64.exe and tts-webui-windows-arm64.exe (the files
# attached to the GitHub release); their SHA256 is computed here. Pure bash + sha256sum.
set -euo pipefail

if [ "$#" -ne 4 ]; then
  echo "usage: $0 <version> <tag> <dist-dir> <out-dir>" >&2
  exit 2
fi
VERSION=$1
TAG=$2
DIST=$3
OUT=$4

HERE=$(cd "$(dirname "$0")" && pwd)
REPO_URL="https://github.com/rsxdalv/TTS-WebUI"
DOWNLOAD="$REPO_URL/releases/download/$TAG"

sha_of() {
  local f="$DIST/$1"
  [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }
  sha256sum "$f" | cut -d' ' -f1 | tr 'a-f' 'A-F'
}

SHA_AMD64=$(sha_of tts-webui-windows-amd64.exe)
SHA_ARM64=$(sha_of tts-webui-windows-arm64.exe)
RELEASE_DATE=$(date -u +%Y-%m-%d)

mkdir -p "$OUT"
# The version manifest is named <PackageIdentifier>.yaml (no ".version"); the validator rejects the other name.
for t in "" .installer .locale.en-US; do
  sed \
    -e "s|@VERSION@|$VERSION|g" \
    -e "s|@TAG@|$TAG|g" \
    -e "s|@DOWNLOAD@|$DOWNLOAD|g" \
    -e "s|@SHA_AMD64@|$SHA_AMD64|g" \
    -e "s|@SHA_ARM64@|$SHA_ARM64|g" \
    -e "s|@RELEASE_DATE@|$RELEASE_DATE|g" \
    -e "s|@REPO_URL@|$REPO_URL|g" \
    "$HERE/templates/TTS-WebUI.Ignition$t.yaml.in" > "$OUT/TTS-WebUI.Ignition$t.yaml"
done
echo "wrote $OUT/TTS-WebUI.Ignition{,.installer,.locale.en-US}.yaml for $VERSION"

#!/usr/bin/env bash
# Validates audio.cpp models on a throwaway Linux x64 machine, CPU only, at the smallest settings,
# and pushes what happened to claude/audiocpp-validate-<batch> after every step.
#
#   bash tests/audiocpp-validate/run.sh <batch> <package>[,<package>...]
#
# Run it from a checkout of claude/audiocpp-validate-base. See README.md beside it.
set -uo pipefail

BATCH="${1:?usage: run.sh <batch> <packages>}"
MODELS="${2:?usage: run.sh <batch> <packages>}"
BRANCH="claude/audiocpp-validate-$BATCH"
REPO="$(git rev-parse --show-toplevel)"
OUT="$REPO/validation-results/$BATCH"
ROOT="${VALIDATE_ROOT:-/tmp/audiocpp-validate}"

# The audio.cpp release the app pins, in its Linux CPU "portable" build, with the checksum GitHub
# lists for it. The app itself offers Windows only; this pin is for validation.
VERSION="v0.9.6"
ASSET="audio-$VERSION-bin-ubuntu-x64-cpu-portable.tar.gz"
SHA="7e447eb6b6c5dffbde9c972c11ff6f4b70442d2301ada2e10e1d9c5ec9c8ac8c"
URL="https://github.com/0xShug0/audio.cpp/releases/download/$VERSION/$ASSET"
GOVERSION="go1.27.4"

cd "$REPO" || exit 1
# A batch name is used once: nothing that is already on the remote is ever overwritten.
if git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1; then
  echo "FAILED: $BRANCH already exists on origin; use another batch name"
  exit 1
fi
git checkout -b "$BRANCH" || exit 1
mkdir -p "$OUT"

publish() {
  git add -f "validation-results/$BATCH" >/dev/null 2>&1
  git commit -qm "validate($BATCH): $1" >/dev/null 2>&1 || true
  for try in 1 2 3; do
    git push -q -u origin "$BRANCH" && return 0
    sleep $((try * 5))
  done
  echo "PUSH FAILED for $BRANCH"
  return 1
}

die() {
  echo "FAILED: $1" | tee -a "$OUT/summary.txt"
  publish "stopped: $1"
  exit 1
}

{
  date -u
  echo "models: $MODELS"
  uname -a
  echo "cpus: $(nproc)"
  free -g
  df -h /tmp
  for u in https://github.com https://huggingface.co https://files.pythonhosted.org https://proxy.golang.org https://go.dev; do
    echo "$u -> $(curl -s -o /dev/null -m 20 -w '%{http_code}' "$u")"
  done
} >"$OUT/environment.txt" 2>&1
publish "started" || exit 1

# eSpeak NG: some models read text with the system's copy on Linux.
if ! ldconfig -p 2>/dev/null | grep -q libespeak-ng; then
  SUDO=""
  [ "$(id -u)" != 0 ] && SUDO="sudo -n"
  { $SUDO apt-get update -qq && $SUDO apt-get install -y -qq espeak-ng libespeak-ng1; } >>"$OUT/environment.txt" 2>&1 ||
    echo "espeak-ng could not be installed" >>"$OUT/environment.txt"
fi

# Go at the version the module wants.
if ! (cd core && GOTOOLCHAIN=auto go version) >>"$OUT/environment.txt" 2>&1; then
  curl -fsSL -m 600 "https://go.dev/dl/$GOVERSION.linux-amd64.tar.gz" -o /tmp/go.tgz || die "no Go: download failed"
  mkdir -p /tmp/gotool && tar -xzf /tmp/go.tgz -C /tmp/gotool || die "no Go: unpack failed"
  export PATH="/tmp/gotool/go/bin:$PATH"
  (cd core && go version) >>"$OUT/environment.txt" 2>&1 || die "no Go"
fi
export GOTOOLCHAIN=auto

# The platform, laid out the way the app expects it.
DEST="$ROOT/platforms/audiocpp"
if [ ! -f "$DEST/platform.json" ]; then
  mkdir -p "$ROOT/dl" "$ROOT/unpack" "$DEST/bin"
  curl -fsSL -m 900 "$URL" -o "$ROOT/dl/$ASSET" || die "audio.cpp download failed"
  echo "$SHA  $ROOT/dl/$ASSET" | sha256sum -c - || die "audio.cpp checksum mismatch"
  tar -xzf "$ROOT/dl/$ASSET" -C "$ROOT/unpack" || die "audio.cpp unpack failed"
  SERVER="$(find "$ROOT/unpack" -type f -name audiocpp_server | head -1)"
  [ -n "$SERVER" ] || die "no audiocpp_server in the archive"
  cp -a "$(dirname "$SERVER")/." "$DEST/bin/"
  chmod +x "$DEST/bin/audiocpp_server"
  printf '{"name":"audiocpp","version":"%s","row":"cpu","sha256":"%s","installed_at":"%s"}\n' \
    "$VERSION" "$SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$DEST/platform.json"
  rm -rf "$ROOT/dl" "$ROOT/unpack"
fi
export LD_LIBRARY_PATH="$DEST/bin:$DEST/bin/lib:${LD_LIBRARY_PATH:-}"
{
  echo "--- audiocpp_server"
  ldd "$DEST/bin/audiocpp_server" | grep -i "not found" || echo "all libraries found"
} >>"$OUT/environment.txt" 2>&1
publish "platform ready"

for pkg in ${MODELS//,/ }; do
  echo "=== $pkg"
  (cd core && AUDIOCPP_VALIDATE_ROOT="$ROOT" AUDIOCPP_VALIDATE_MODELS="$pkg" AUDIOCPP_VALIDATE_OUT="$OUT" \
    go test ./internal/platform/audiocpp -run '^TestValidateModels$' -v -count=1 -timeout 60m) >"$OUT/$pkg.test.log" 2>&1
  code=$?
  tail -c 20000 "$OUT/$pkg.test.log" >"$OUT/$pkg.test.log.tail" && mv "$OUT/$pkg.test.log.tail" "$OUT/$pkg.test.log"
  if [ $code -eq 0 ] && grep -q '"ok": true' "$OUT/$pkg/result.json" 2>/dev/null; then verdict=PASS; else verdict=FAIL; fi
  echo "$verdict $pkg" | tee -a "$OUT/summary.txt"
  publish "$verdict $pkg"
done

echo "DONE" >>"$OUT/summary.txt"
publish "done"
cat "$OUT/summary.txt"

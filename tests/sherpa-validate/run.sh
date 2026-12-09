#!/usr/bin/env bash
# Installs sherpa-onnx models through the app's own code, runs each once with the real
# program and checks the output mechanically. Linux x64 or Windows (Git Bash), CPU.
#
#   bash tests/sherpa-validate/run.sh <asset>[ <asset>...]
#
# See README.md beside it.
set -uo pipefail

[ $# -ge 1 ] || { echo "usage: run.sh <asset>..." >&2; exit 2; }
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
ROOT="${VALIDATE_ROOT:-${TMPDIR:-/tmp}/sherpa-validate}"
mkdir -p "$ROOT"
# Windows programs need a Windows path
command -v cygpath >/dev/null && ROOT="$(cygpath -m "$ROOT")"
cd "$REPO/core" || exit 1

if ! GOTOOLCHAIN=auto go version >/dev/null 2>&1; then
  GOVERSION="go1.27.4"
  curl -fsSL -m 600 "https://go.dev/dl/$GOVERSION.linux-amd64.tar.gz" -o /tmp/go.tgz || { echo "FAILED: no Go"; exit 1; }
  mkdir -p /tmp/gotool && tar -xzf /tmp/go.tgz -C /tmp/gotool || exit 1
  export PATH="/tmp/gotool/go/bin:$PATH"
fi
export GOTOOLCHAIN=auto

LIST="$(IFS=,; echo "$*")"
ONNX_VALIDATE_ROOT="$ROOT" ONNX_VALIDATE_ASSETS="$LIST" \
  go test ./internal/platform/onnx -run '^TestValidateModels$' -v -count=1 -timeout 60m

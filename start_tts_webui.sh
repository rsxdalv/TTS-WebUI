#!/bin/bash

# Starts the app with the Go launcher. There is no installer step: engines are installed from the
# launcher's Extensions page, each into its own venv (uv is fetched the first time).
cd "$(dirname "$0")" || exit 1

LAUNCHER=""
case "$(uname -s)" in Darwin) OS=macos ;; *) OS=linux ;; esac
case "$(uname -m)" in arm64|aarch64) ARCH=arm64 ;; *) ARCH=amd64 ;; esac
for candidate in "./tts-webui" "./tts-webui-$OS-$ARCH"; do
    if [ -x "$candidate" ]; then LAUNCHER="$candidate"; break; fi
done
if [ -z "$LAUNCHER" ]; then
    echo "The launcher was not found here (tts-webui or tts-webui-$OS-$ARCH)."
    echo "Download the TTS WebUI zip again (it contains the launchers) or build it: cd core && go build -o ../tts-webui ./cmd/tts-webui"
    exit 1
fi
exec "$LAUNCHER" launch --start "$@"

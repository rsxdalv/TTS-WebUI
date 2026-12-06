#!/bin/bash

# Double-click this file on macOS to start TTS WebUI: it runs the Go launcher and the app. Engines are installed from
# the launcher's Extensions page, each into its own venv. On Linux and Windows run the launcher directly
# (./tts-webui launch --start, tts-webui.exe).
cd "$(dirname "$0")" || exit 1

case "$(uname -m)" in arm64|aarch64) ARCH=arm64 ;; *) ARCH=amd64 ;; esac
LAUNCHER=""
for candidate in "./tts-webui" "./tts-webui-macos-$ARCH"; do
    if [ -x "$candidate" ]; then LAUNCHER="$candidate"; break; fi
done
if [ -z "$LAUNCHER" ]; then
    echo "The launcher was not found here (tts-webui or tts-webui-macos-$ARCH)."
    echo "Download the TTS WebUI zip again (it contains the launchers) or build it: cd core && go build -o ../tts-webui ./cmd/tts-webui"
else
    "$LAUNCHER" launch --start
fi

# Keep the terminal window open after the launcher exits
echo
echo "Press any key to close this window..."
read -n 1

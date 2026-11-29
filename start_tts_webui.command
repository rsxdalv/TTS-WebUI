#!/bin/bash

# This script allows double-clicking to start the TTS WebUI on macOS
cd "$(dirname "$0")" || exit 1

./start_tts_webui.sh

# Keep the terminal window open after the script finishes
echo
echo "Press any key to close this window..."
read -n 1

#!/bin/bash
# Clone every repo of repos.txt, outside the TTS-WebUI tree, and record what happened.
#   ./clone.sh [destination]        (default: ../../../engines, or $SURVEY_ENGINES_DIR)
# "missing" means GitHub asked for credentials: the repo does not exist, or is private to you.
here=$(cd "$(dirname "$0")" && pwd)
dest=${1:-${SURVEY_ENGINES_DIR:-$here/../../../engines}}
mkdir -p "$dest"
export GIT_TERMINAL_PROMPT=0
grep -v '^#' "$here/repos.txt" | cut -d'|' -f1 | while read -r name; do
  url="https://github.com/rsxdalv/tts_webui_extension.$name"
  # bark_legacy is not under rsxdalv; the only copy found is in the TTS-WebUI organisation
  [ "$name" = bark_legacy ] && url="https://github.com/TTS-WebUI/tts_webui_extension.$name"
  if [ -d "$dest/$name/.git" ]; then
    echo "$name|cloned|$(git -C "$dest/$name" rev-parse HEAD)"
  elif out=$(git clone -q "$url" "$dest/$name" 2>&1); then
    echo "$name|cloned|$(git -C "$dest/$name" rev-parse HEAD)"
  elif echo "$out" | grep -qiE 'could not read Username|not found|Authentication'; then
    echo "$name|missing|"
  else
    echo "$name|refused|$(echo "$out" | tr '\n|' '  ' | head -c 200)"
  fi
done | tee "$here/clone-status.txt"

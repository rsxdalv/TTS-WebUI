#!/bin/bash
# The environment for the stubbed runs: the host's own requirements plus CPU torch. No model libraries.
#   ./setup_env.sh [venv dir]       (default: ../../../venvs/harness)
set -e
here=$(cd "$(dirname "$0")" && pwd)
venv=${1:-$here/../../../venvs/harness}
uv venv --python 3.11 "$venv"
uv pip install --python "$venv/bin/python" --index-url https://download.pytorch.org/whl/cpu torch torchaudio
uv pip install --python "$venv/bin/python" numpy scipy "gradio==5.49.1" deprecated mutagen fastapi uvicorn \
  ffmpeg-python matplotlib typer gradio-iconbutton pytest httpx
echo "now: $venv/bin/python $here/run.py --all"

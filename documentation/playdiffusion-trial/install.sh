#!/usr/bin/env bash
# Usage: ./install.sh /path/to/workdir      (needs: git, curl, uv, ffmpeg; ~12 GB free disk)
# Creates   $W/venv        python 3.11 venv, CPU torch
#           $W/upstream    PlayDiffusion checkout (pinned commit) + our patch applied
#           $W/weights     the 6 model files from HF PlayHT/PlayDiffusion (10.3 GB)
set -euo pipefail
W=$(realpath -m "${1:-playdiffusion-work}")
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$W" && cd "$W"

# 1. upstream at the commit this was tested with, plus the CPU patch
[ -d upstream ] || git clone https://github.com/playht/PlayDiffusion.git upstream
git -C upstream checkout -q f2204ba3f4b2aefa04d7ecaf927327772762d010
git -C upstream apply --check "$HERE/patches/0001-cpu-only-mmap-no-cuda.patch" 2>/dev/null \
  && git -C upstream apply "$HERE/patches/0001-cpu-only-mmap-no-cuda.patch" || echo "(patch already applied)"

# 2. python 3.11 venv with CPU-only torch 2.6.0 (no CUDA wheels, ~200 MB instead of ~3 GB)
uv venv --python 3.11 venv
PY=venv/bin/python
uv pip install --python $PY torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu

# 3. fairseq2 0.4.4 + its native lib fairseq2n 0.4.4 (CPU, manylinux wheel, only on Meta's index, not on PyPI)
uv pip install --python $PY --index-strategy unsafe-best-match \
  --extra-index-url https://fair.pkg.atmeta.com/fairseq2/whl/pt2.6.0/cpu \
  --extra-index-url https://download.pytorch.org/whl/cpu \
  fairseq2==0.4.4 fairseq2n==0.4.4

# 4. upstream's pinned deps (minus boto3-only bits we do not use at runtime) + local whisper for word timings
uv pip install --python $PY --index-strategy unsafe-best-match \
  --extra-index-url https://download.pytorch.org/whl/cpu \
  numpy==1.24.3 nltk==3.9.1 "git+https://github.com/playht/python-syllables.git" jiwer==3.1.0 \
  pydantic==2.11.5 soundfile==0.13.1 tqdm python-decouple==3.8 safetensors==0.5.3 tokenizers==0.21.1 \
  librosa==0.10.1 scipy==1.11.4 scikit-learn==1.3.2 einops==0.8.1 torchtune==0.6.1 torchao==0.11.0 \
  huggingface-hub==0.31.4 unidecode==1.4.0 boto3 openai-whisper
# 4b. fixes for version drift (see README "environment fixes")
uv pip install --python $PY "pyarrow<18" "pandas<2.3" "setuptools<81"
uv pip uninstall --python $PY triton || true
uv pip install --python $PY --no-deps -e upstream

# 5. weights (resumable)
mkdir -p weights && cd weights
for f in kmeans_10k.npy tokenizer-multi_bpe16384_merged_extended_58M.json voice_encoder_1992000.pt \
         v090_g_01105000 xlsr2_1b_v2_custom.pt last_250k_fixed.pkl; do
  curl -fL --retry 5 -C - -o "$f" "https://huggingface.co/PlayHT/PlayDiffusion/resolve/main/$f"
done
echo "done. run:  $W/venv/bin/python $HERE/edit_cpu.py --weights $W/weights ..."

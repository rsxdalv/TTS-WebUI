# Issue triage: PlayDiffusion

Checked 2026-12-09 against `origin/main` (058345ce, Go rewrite) and release v1.5.2. Nothing was run or downloaded.
Builds on [515-playdiffusion.md](../archive/core-rewrite/model-requests/515-playdiffusion.md) (2026-12-07).

| issue | verdict | effort | one line |
| --- | --- | --- | --- |
| [#515](https://github.com/rsxdalv/TTS-WebUI/issues/515) | close-wontdo | (add would be L) | Upstream is archived, it needs fairseq2 (no Windows build), and no audio.cpp or ONNX version is known. |

## #515 speech editing and cloning with PlayDiffusion

Still true that the app does not have it: no `playdiffusion` in the extension catalogs, `core` or `frontend` on `origin/main`, so not in v1.5.2 either.

New since the earlier note:
- [playht/PlayDiffusion](https://github.com/playht/PlayDiffusion) is **archived** (GitHub API; last commit 2025-10-01, last push 2026-06-11).
- `fairseq2` is used for the XLS-R speech encoder and its batching/padding helpers (`src/playdiffusion/models/speech_tokenizer/xlsr_encoder.py`, `speech_tokenizer.py`). Replacing it means porting that encoder and loading the custom `xlsr2_1b_v2_custom.pt`, in a fork we would own. The speech tokenizer and voice embedding also use CUDA streams.
- `fairseq2n` on PyPI ships Linux and macOS wheels only.
- The earlier note says the platform runs no audio-in task. `origin/main` now runs `vc` and `sep` (`core/internal/platform/audiocpp/audiotask.go`), but not `edit` or `s2s`, so Vevo2's speech editing is still not runnable.

Confirmed unchanged: Apache-2.0, English, about 10.3 GB of weights, Python 3.11 / torch 2.6.0 pins.
Not confirmed: VRAM need; whether the fairseq2 port would work; Vevo2 editing quality (its licence is CC-BY-NC-ND-4.0).

Draft reply:

> Closing this one. PlayDiffusion's repository is now archived, it depends on fairseq2, which has no Windows build, and I know of no audio.cpp or ONNX version. If you are on Linux or WSL, the upstream demo is still the way to try it. Happy to reopen if a maintained port without fairseq2 appears.

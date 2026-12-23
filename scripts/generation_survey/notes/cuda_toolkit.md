# cuda_toolkit

## Wiring
- Not an audio engine (a tool). System A decorators: none; no `tts_webui.*` import.
- UI: direct `.click` on `install_cuda_toolkit` (`api_name="install_cuda_toolkit"`) and `check_cuda_version` (`main.py:89-98`).
- Generator: no.
- `openai_api_adapter.py`: no.
- Saves itself: no audio; runs `conda`/`micromamba install`.

## Affected by B or by deleting system A
- Nothing. Drop from the generation runs.

## Broken under A
- Nothing found by reading. Stale metadata only: `main.py:113-115` says `extension_cuda_toolkit`.

# Issue triage: VibeVoice (2026-12-09)

| issue | verdict | effort | one line |
|---|---|---|---|
| [#559](https://github.com/rsxdalv/TTS-WebUI/issues/559) FlashAttention2 not installed | fix | S | Still true: the extension hard-defaults to `flash_attention_2` with the switch hidden |
| [#562](https://github.com/rsxdalv/TTS-WebUI/issues/562) download stuck? | close-duplicate | - | Not a hang (reporter confirmed); missing progress is #394 / #488 |
| [#590](https://github.com/rsxdalv/TTS-WebUI/issues/590) VibeVoice 1.5B via API | add | S | No API route in either app; an adapter in the extension covers it |
| [#626](https://github.com/rsxdalv/TTS-WebUI/issues/626) Realtime 0.5B | keep | M | Not served; needs a new Python extension, audio.cpp has only 1.5B / 7B |

Release state: v1.5.2 (Python app) and `origin/main` (Go rewrite, unreleased) use the same extension, [tts_webui_extension.vibevoice](https://github.com/rsxdalv/tts_webui_extension.vibevoice), unchanged since 2025-10-03. `origin/main` also offers VibeVoice 1.5B through audio.cpp (unreleased). Model facts and the build route come from `documentation/archive/core-rewrite/model-requests/590-*.md` and `626-*.md` (2026-12-07); sizes and licences were not re-fetched. Nothing was run here.

## #559
- Evidence: extension `backend_api.py:38` `attn_implementation="flash_attention_2"`, passed to `from_pretrained` in `load_model`; `main.py:86-91` has an `sdpa` choice but `visible=False`.
- Fix: default to `sdpa`. Checking that `flash_attn` imports is not enough: one commenter installed it and then hit "only Ampere GPUs or newer" on a Turing card. Mac has no `flash_attn`; with `sdpa` it gets past this error, but the rest of the Mac path (CPU, bfloat16) is untested.
- A Mac fix was promised in the thread on 2025-09-03.
- Workaround without a fix: on `origin/main` the audio.cpp VibeVoice 1.5B needs no flash-attn (not in v1.5.2).

Draft reply (post after the fix):
> Fixed: the VibeVoice extension now uses `sdpa` attention by default, so FlashAttention2 is no longer needed. Please update the extension. This also covers GPUs older than Ampere. Mac is not tested yet; please report back if it fails further on.

## #562
- Evidence: the reporter's own comment says it was a very slow download with a progress bar that did not move. The repo in their log, `microsoft/VibeVoice-Large`, is gone; the extension now loads `rsxdalv/VibeVoice-Large` (`main.py:452`).

Draft reply:
> This was a slow first download rather than a hang: the Large model is many gigabytes and the bar does not move until a file finishes. Better download progress is tracked in #488 / #394, so closing this one.

## #590
- Evidence: the extension has no API adapter (repo holds only `main.py`, `backend_api.py`, `__init__.py`). `core/internal/openaiapi` bridges audio.cpp for transcription only (`transcriptions_local.go`), not speech.
- Cheapest: `openai_api_adapter.py` in the extension (about 80 lines) plus `openai_model` in the catalog entry. `voice` = file in `voices/vibevoice` (comma list for several speakers); CFG and steps as settings; no language field needed. This works for v1.5.2 users too. Do #559 first.
- Later (M): a general audio.cpp speech bridge. The app cannot send per-speaker samples to audio.cpp (`frontend/src/audiocpp-ui/families/vibevoice.tsx:1-2`), so it would not meet the per-speaker voice requirement on its own.
- Since the 2026-12-07 note: audio.cpp 1.5B Q8 passed validation with a `Speaker 1:` script and now has a studio page with options.

Draft reply:
> VibeVoice is not reachable through the OpenAI-compatible API yet. The plan is a small adapter in the VibeVoice extension: `voice` picks the sample(s) from `voices/vibevoice`, with CFG scale and inference steps as settings.

## #626
- Evidence: no Realtime 0.5B entry in the audio.cpp model lists; the extension pins `vibevoice @ git+https://github.com/rsxdalv/vibevoice@stable`, which has no streaming model class (per the 626 note).
- Model: MIT, one 2.04 GB weights file, English (nine more languages experimental), fixed preset voices and no cloning. Upstream [microsoft/VibeVoice](https://github.com/microsoft/VibeVoice) was last pushed 2026-10-08, not archived.
- Cheapest: a separate small extension with its own venv (`transformers<5`), about 150 lines and a page, a day including a real run. Do not patch the old extension.
- Worth it: low priority. One request, no cloning, and small fast English TTS is already covered by other engines.

Draft reply:
> VibeVoice-Realtime 0.5B is not supported yet: the current extension is built on older code without the streaming model, and audio.cpp only has the 1.5B and 7B. Keeping this open. Until then Microsoft's own demo in their VibeVoice repository can run it (use a separate Python environment).

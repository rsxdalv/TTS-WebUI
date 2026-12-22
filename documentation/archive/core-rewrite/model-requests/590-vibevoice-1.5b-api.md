# #590 VibeVoice-1.5B support via API (and the VibeVoice bugs #559, #562)

Read on 2026-12-07 (branch `epic/sfx`, HEAD `48cc1f62`).

## 1. Request

[Issue #590](https://github.com/rsxdalv/TTS-WebUI/issues/590), open, filed 2025-10-04 by a SillyTavern user. Wants VibeVoice-1.5B served through TTS-WebUI's API (the OpenAI-compatible speech API,
`documentation/core-rewrite/OPENAI-API.md`, default port 7778) with this acceptance list:
a VibeVoice-1.5B preset in the API config; settable CFG scale; settable inference steps; number of speakers (min 1); per-speaker voice sample from `voices/vibevoice`;
temperature if applicable; language if applicable.
One comment (+1): also the **large** model "for better quality", and **WAV** output.

Related, both open and both about the Python extension, not about the request:
- [#559](https://github.com/rsxdalv/TTS-WebUI/issues/559) "FlashAttention2 not installed" (2025-08-29): `ImportError: ... flash_attn seems to be not installed` on Windows, Mac and Ubuntu.
- [#562](https://github.com/rsxdalv/TTS-WebUI/issues/562) "download stuck?" (2025-09-03): `Fetching 10 files: 0/10`; the owner confirmed it is only slow, with no progress shown.

## 2. Model facts

| | |
|---|---|
| Upstream | `microsoft/VibeVoice-1.5B` (HF API: license `mit`, 3 safetensors shards, last modified 2026-01-22). The 7B "Large" repo `microsoft/VibeVoice-Large` answers 401 now (taken down); copies live on (`rsxdalv/VibeVoice-Large`, `vibevoice/VibeVoice-7B`, `audio-cpp/VibeVoice-7B-GGUF`) |
| What it is | long-form, multi-speaker (up to 4) conversational TTS, "Speaker 1: ... Speaker 2: ..." script, voice cloning from one reference WAV per speaker; English and Chinese |
| License | MIT, commercial use yes (audio.cpp's table) |
| Sizes | audio.cpp GGUF 1.5B: q8_0 3 224 706 114 B (3075 MiB), bf16 5 420 026 434 B (5168 MiB), also a `q4-ios` file (1.7 GB) that audio.cpp does not list; 7B q8_0 10 581 659 618 B (10 GB) in `audio-cpp/VibeVoice-7B-GGUF` |

## 3. Coverage

**audio.cpp: yes**, family `vibevoice` (`model_specs/vibevoice.json`, v0.9.6): status `supported`, task `tts`, modes offline + streaming, capabilities `multi_speaker`, `long_form`.
Packages: `vibevoice_1_5b_q8_0` (default, offered), `vibevoice_1_5b_bf16`, `vibevoice_7b_q8_0` (other repo `audio-cpp/VibeVoice-7B-GGUF`; the last two are not offered, "variant of the default").
Request options (spec and `docs/tts.md`): `voice_samples` (comma-separated **server-side file paths**, ordered by speaker; cannot be combined with `voice_ref`), `num_inference_steps`
(default: checkpoint's), `guidance_scale` (CFG, 1.3), `temperature` 1, `do_sample` false, `top_k` 50, `top_p` 1, `seed` 1234, `max_tokens`, `max_length_times`. The number of speakers
is not an option: it follows the speaker labels in the text and the number of reference WAVs. **No language option** (it handles en/zh itself). Streaming is supported.
Everything the issue's acceptance list asks for exists in audio.cpp except a "speaker count" field and a language field, which are not needed.

**ONNX: none found** (no sherpa-onnx or ONNX VibeVoice TTS; `core/internal/platform/onnx` has nothing for it). Also exists: VibeVoice-ASR family (`vibevoice_asr`, `_streaming`) in audio.cpp, a different task.

**Python: yes, and it already ships.** `tts_webui_extension.vibevoice` (repo `rsxdalv/tts_webui_extension.vibevoice`, v0.2.2, last commit 2025-10-03), catalog entry "VibeVoice (Early Access)" in
`core/internal/serverpy/extcatalog/catalogdata/extensions.json`. It wraps `rsxdalv/vibevoice@stable` (transformers) in a Gradio UI: two tabs (`rsxdalv/VibeVoice-Large` 7B and `microsoft/VibeVoice-1.5B`),
1-4 speakers, CFG scale slider (1.0-2.0, 1.3), inference steps (5-100), voices scanned from `./voices/vibevoice/*.wav` plus a "Download voices" button, a hidden attention dropdown. It has **no OpenAI adapter**
(no `openai_api_adapter.py`, no `openai_model` in the catalog entry), so it cannot answer `/v1/audio/speech`.

## 4. Served today?

- **UI: SERVED (Python)**: the extension runs as a Gradio/shim page; both 1.5B and Large are there.
- **UI: INSTALLABLE (audio.cpp)**: the generated card for `vibevoice_1_5b_q8_0` installs a 3.1 GiB model on the audio.cpp page. It can speak a **single** voice at most: `models.generated.json` has no `reference` flag for
  vibevoice (the spec has no `clone` task and no `speaker_reference` capability, only `voice_samples`), so the page shows no reference input and `Speak` sends no `voice_samples`/`voice_ref` and no options. `guidance_scale`,
  `num_inference_steps` and the temperature cannot be set (same gap as Maya1: no request options for TTS families, `gen.go:39`, `server.go:353`). Not run: whether audio.cpp speaks without any voice sample is unknown.
- **API (the actual request): NOT SERVED.** The OpenAI listener serves only engines that registered through an adapter (OPENAI-API.md, "Adding an engine"); the VibeVoice extension has none, and audio.cpp models are not
  bridged to the listener at all (`core/internal/openaiapi` has no audio.cpp code; the audio.cpp server runs on a random loopback port, `server.go:229`).

## 5. Solution

Two routes; **recommended: audio.cpp for the API, keep the Python extension for the UI and as the fallback** (audio.cpp: GGUF 3 GB, Vulkan/CPU, no torch, no flash-attn, no multi-GB HF cache; Python: CUDA, flash-attn/sdpa, 1.5B bf16 ~5.4 GB download plus Large).

**A. Fix the Python bugs first (small, makes the existing extension work).** Both live in the extension repo, not in this app.
- #559: `VibeVoiceDemo.__init__` defaults `attn_implementation="flash_attention_2"` and the dropdown that could change it is `visible=False`. Load with `sdpa` unless `flash_attn` imports (try/except around `import flash_attn`), keep the dropdown hidden. Workaround for users now: none in the UI; install a flash-attn wheel that matches Python/torch/CUDA (the commenters' wheels), which is the fragile route. Mac has no flash-attn at all, so the fallback is the real fix.
- #562: not a hang, a slow first download with no progress; the Large tab pulls ~10 files (7B, tens of GB) from `rsxdalv/VibeVoice-Large`. Tell users to wait or pre-download with `huggingface-cli download`, show a note in the tab. The extension now loads `rsxdalv/VibeVoice-Large` (the log in the issue shows the old `microsoft/VibeVoice-Large`, which is gone).

**B. OpenAI/SillyTavern route, Python (the MMS pattern in OPENAI-API.md "Adding an engine").** Add `openai_api_adapter.py` to the extension: `tts_fn(text, voice, ...)` building the "Speaker N:" script, `voices` from `voices/vibevoice/`, `register()`
calling `setup_oai_server(model="vibevoice", host="127.0.0.1")` only when `OPENAI_PROXY_HOST` is set, depend on `tts_webui_extension.openai_tts_api`; then add `"openai_model": "vibevoice"` to the catalog entry. Size: one file of about 80 lines in the extension repo + one catalog line.
Mapping for the issue's list: `voice` = a file name in `voices/vibevoice` (one speaker; `"voice": "a,b"` for several), CFG scale and steps as extension settings (the OpenAI schema has no field for them; extra JSON fields are the harness's call, not checked), language: none needed. WAV: the listener already returns WAV by default.

**C. OpenAI/SillyTavern route, audio.cpp (preferred long term, shared by every audio.cpp model, not only VibeVoice).** Needs: (1) request options for TTS families in the generator and `Speak` (also fixes Maya1, #615);
(2) for VibeVoice, send reference clips as `voice_samples` file paths or `voice_ref`: audio.cpp's server takes server-local paths, so the platform copies the chosen WAVs from `voices/vibevoice` into its folder and passes the paths, or allows `voice_ref` for one speaker;
(3) a bridge: register each installed audio.cpp model in the Go listener as an in-process route to the platform's `Speak` (no Python engine; `ensure()` in `openaiapi/routes.go` starts the server on demand). Estimated 300-500 lines in Go (`openaiapi` + `audiocpp`), new tests. Needs a decision which way to expose the extras (CFG, steps) through the OpenAI schema: a `options` extension field or a per-model preset on `/tools/api_config`.

**Large model (the +1):** Python: the Large tab exists. audio.cpp: `vibevoice_7b_q8_0` is a 10 GB file, more than the dev machine's GTX 1070 (8 GB) holds, so it would run mostly on the CPU (speed not measured). Offering it is one `-also-offer vibevoice_7b_q8_0` in the generator.

User instructions today:
- UI with several speakers, cloning, CFG and steps: install the **VibeVoice (Early Access)** extension (Extensions page), open its page, "Download voices" once, restart the extension, pick speakers, write "Speaker 1: ... Speaker 2: ...". On Windows/Linux with NVIDIA, install a matching flash-attn wheel if it errors (#559); Mac needs the fix in A.
- SillyTavern: **not possible yet** with VibeVoice; use another OpenAI-served engine (Kokoro, MMS, Chatterbox) until B or C is done.

## 6. Verified vs not

Read: issues and comments, HF API (license, files, sizes, repo availability), audio.cpp spec/docs, the extension's source (`main.py`, `backend_api.py`, `pyproject.toml`), catalog JSON, platform and listener code. Not run: nothing installed or downloaded; no audio; the extension's behavior with `sdpa` and a Mac are untested; audio.cpp VibeVoice without a voice sample is untested.

## 7. Suggested reply to the issue

> VibeVoice-1.5B runs in two ways in the new app: the Python "VibeVoice (Early Access)" extension (CFG scale, inference steps, 1-4 speakers, voices from `voices/vibevoice`) and audio.cpp's GGUF build (1.5B Q8 3 GB; 7B is 10 GB). Neither is reachable through the OpenAI-compatible endpoint yet: the extension has no API adapter and audio.cpp models are not bridged to it.
> The plan is an adapter for the extension (CFG, steps and speaker voices as settings) and, later, a generic bridge for audio.cpp models. The related FlashAttention2 error (#559) is the extension's default attention setting and will fall back to `sdpa`; the "download stuck" (#562) is a slow first download with no progress bar.

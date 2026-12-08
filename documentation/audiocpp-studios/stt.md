# audio.cpp studios: speech to text

Added 2026-12-08. All 38 audio.cpp families that can transcribe and have a supported download are installable (Extensions
page) and have a studio at `/audiocpp-ui/<family>`.

**Cloud smoke test (2026-12-08, Linux CPU, one short English clip):** 35 models run, 34 passed, VibeASR failed to load.
31 wrote the sentence out exactly. GigaAM and Haas (Russian, Japanese) returned noise, which says nothing about their own
languages; SAMSONE described the clip instead. FireRedAudio and Ming were not tried as transcribers and Nemotron
Transcribe was not run. Per model: `documentation/audiocpp-validate/RESULTS.md`. Word times, speakers, translation, long
recordings and the studios with a real model are untested. What the rest of this page says about a model comes from
audio.cpp v0.9.6's specs, docs and source.

## What was checked

- Go tests and the TypeScript type-check pass (`extcatalog`'s `TestRealCatalogRequires` fails as it did before, from a
  fetched catalog cache).
- All 38 pages render in the running app with the server's answers faked: a Transcribe button, no console errors.
  One full run on the Parakeet page with a faked answer (the recording left the browser as a 16 kHz WAV). The other
  pages' settings were not clicked through.
- The transcribe route, the OpenAI-style endpoint and MCP were tested against fake servers only.

## How to use it

| Way in | How | Limits |
|---|---|---|
| Studio | `/audiocpp-ui/<family>`: a file or a microphone recording; text, timed pieces, words, txt/srt/vtt/json | Up to 25 minutes. Transcripts stay in the browser, nothing is saved to History |
| App route | `POST /api/go-data/audiocpp/transcribe` `{model, audio (base64 16-bit WAV), language?, options?}` | 48 MiB of WAV |
| OpenAI style | `POST /v1/audio/transcriptions` (port 7778), `model` = the installed model's id; `whisper-1` when Whisper is not installed | 25 MB; non-WAV needs ffmpeg; no `prompt`, no translation target, no options |
| MCP in the Assistant | `list_capabilities` kind `asr`, then `run_capability` with `audio` = a clip name | Only clips the app holds (its own and the Outputs history); a user's file cannot be attached |
| `tts-webui mcp` | `transcribe_audio` with `audio_base64` | Goes through the OpenAI-style endpoint, which must be running |

The app must be restarted to pick up the new models and routes.

## Families

Sizes are download sizes. The smoke test above says nothing about the settings and limits in these rows.

| Family | MB | Gives | Page offers | Issues and unknowns |
|---|---:|---|---|---|
| `citrinet_asr` | 38 | text, English | nothing to set | Punctuation and times unknown |
| `moonshine_asr` | 57 | text, English | chunking | |
| `kroko_asr` | 159 | words | names and terms, decoding, pause splitting | The package is English only (the family lists 10 languages) |
| `samsone` | 191 | descriptions, English | question about the clip | **Not a transcriber** in testing. 30 s at most. Last choice for `whisper-1` |
| `whistle_asr` | 210 | text, 7 languages | language | 30 s at most, refused only after sending |
| `sense_asr` | 242 | words with the switch | language, written form, tags, word times | Chunking is forced away from the voice detector, which is not shipped |
| `niagara_asr` | 243 | text, English | nothing to set | No chunking: a long recording may run out of memory |
| `owsm` | 316 | segments | language and translation (ISO 639-3), word times, beams | |
| `gigaam_asr` | 421 | words | word times, chunking | |
| `granite5asr` | 481 | words | language, chunking | |
| `canary_asr` | 722 | text | language, translate into, punctuation | No auto language (English if none) |
| `haas_asr` | 839 | words, Japanese | word times, tags, chunking | Long-file setting taken from the Parakeet source |
| `parakeet_tdt` | 873 | words, 25 languages | word times, chunking | Long-file setting from the docs |
| `nemotron_asr` | 887 | words | language, tags, look-ahead | No speakers (they need a probability file) |
| `fun_asr_nano` | 996 | text | language, digits, chunking | Context prompt not sent. Upstream "wip" |
| `phonon2_asr` | 1128 | words, English | names and terms, chunking | |
| `underdog_bark3` | 1241 | words, English | names and terms, word times, chunking | Hotword separator not documented |
| `vibeasr` | 1624 | text | plain or JSON, context | **Does not load**: see below |
| `crisperwhisper` | 1636 | words | language, verbatim or clean, word times | Non-commercial. Its verbatimize and align modes are not offered |
| `lfm2_audio` | 1737 | text, English | Transcribe tab | Speech model that also transcribes |
| `moss_transcribe_diarize` | 1748 | speakers and segments | instruction, token limit | Hitting the token limit is an error. Answer shape unverified |
| `lfm3_audio` | 2082 | text | Transcribe tab: language, answer instead, thinking | Speech model that also transcribes |
| `hviske_asr` | 2323 | text | language, punctuation, beams, sampling | Non-commercial |
| `qwen3_asr` | 2358 | text | language, chunking | No word times (needs a forced aligner the app does not install) |
| `confucius4_r2t2` | 2362 | text | language, token limit | Context and hotwords not sent |
| `hviske_asr_v6` | 2673 | text, Danish | punctuation, capitals, beams | Non-commercial |
| `higgs_audio_stt` | 3011 | text, English | thinking, token limit, chunking | |
| `granite_speech5` | 3144 | text | language, translate into | Keyword terms not sent |
| `owsm_ctc` | 3859 | text | language and translation | |
| `cohere_asr` | 3943 | text, 14 languages | language, punctuation, chunking | The 256-token default per piece may cut fast speech |
| `voxtral_realtime` | 4868 | text | token limit, decoding | Not live here. No language choice |
| `index_echo` | 4869 | translation, from Chinese | target language, glossary | Its subtitle cues stay inside the text. The OpenAI endpoint always gives English |
| `audio_flamingo` | 5202 | text | instruction or question | Non-commercial. At least 1 s. Buttons still say Transcribe when asking a question |
| `vibevoice_asr` | 9401 | speakers and segments | context, language, chunking | Speakers may not carry across pieces |
| `vibevoice_asr_streaming` | 9401 | speakers and segments | context, language, chunking | Not live here. If turns carry no text, speakers are lost |
| `firered_audio` | 13327 | text | Transcribe tab: language, length | **Without a language it assumes Chinese** (API and MCP calls) |
| `ming3_audio` | 19242 | text | Transcribe tab: instruction, thinking, length | No chunking |
| `nemotron_transcribe` | 21019 | words and speakers | transcribe, translate, ask, identify language | Third-party hosted. How much audio fits is unknown |

`audio8_asr` and `edda_asr` also transcribe but audio.cpp marks their downloads unsupported: not installable.

## Open across the group

- **VibeASR:** Microsoft's GGUF files use tensor type numbers audio.cpp does not read until
  `tools/community_models/convert_vibeasr_gguf.py` has rewritten them. The app installs the files as published, so loading
  fails (confirmed in the cloud). Fixing it means doing that rewrite at install.
- The audio.cpp release likely ships no voice-detector file, so "vad" chunking is removed from the choices. Not confirmed
  by looking inside the release archive.
- No resampler library is shipped, so every recording is sent as 16 kHz mono.
- A context prompt (`text` in audio.cpp) is not carried by any route.
- Live (streaming) transcription is not offered: every model is loaded offline.
- The planned sherpa-onnx round (`SHERPA-ROUND.md`) can plug into `openaiapi.Transcriber` and the MCP provider interface.

## Validation

`tests/audiocpp-validate/run.sh` has a speech-to-text branch: it transcribes the English clip PocketTTS Small makes and
records what was heard and how much of the sentence matched.

## Code

Platform `core/internal/platform/audiocpp/transcribe.go`; studios `frontend/src/audiocpp-ui/shared/stt.tsx` and
`families/<family>.tsx`; OpenAI `core/internal/openaiapi/transcriptions_local.go` and
`core/internal/launcher/openai_stt_audiocpp.go`; MCP `core/internal/mcp/` and `core/react_ui_backend/mcp_clips.go`.

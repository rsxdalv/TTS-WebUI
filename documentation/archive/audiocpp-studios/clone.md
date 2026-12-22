# audio.cpp studios: voice cloning group

16 studios, one file each in `frontend/src/audiocpp-ui/families/`, shared parts in `frontend/src/audiocpp-ui/shared/clone.tsx`.
Nothing here was type-checked, tested or opened in a browser, and no model was downloaded.

## Studios

| Family | Title | Views | Route | Size (MB) | Issues |
|---|---|---|---|---|---|
| `chatterbox` | Chatterbox | Clone | `/audiocpp-ui/chatterbox` | 1991 | Clone and sampling settings are fixed when a voice is prepared, so a later change may be refused until the server restarts. 19 languages listed but no language option. The package's voice-conversion task is not offered. Generate is not blocked without a clip. |
| `chatterbox_turbo` | Chatterbox Turbo | Speak | `/audiocpp-ui/chatterbox_turbo` | 666 | Upstream status "testing". No cloning, one voice. Only 2 of its 19 tags (`[laugh]`, `[sigh]`) are named in the docs. |
| `xtts_v2` | XTTS v2 | Clone | `/audiocpp-ui/xtts_v2` | 541 | License not listed. Needs a clip (the page blocks without one). |
| `pocket_tts` | PocketTTS | Speak | `/audiocpp-ui/pocket_tts` | about 146 | The hand-written `pocket-tts-en` has no clone flag, options or languages, so the model shows voices only although PocketTTS can clone. |
| `pocket_tts_small` | PocketTTS Small | Built-in voice, Clone a voice | `/audiocpp-ui/pocket_tts_small` | 110 | Some settings are captured at session preparation and may be ignored or refused later. Saved voice states need server-side paths: not offered. |
| `f5_tts` | F5-TTS Habibi | Clone | `/audiocpp-ui/f5_tts` | 1338 | Only the Arabic Habibi package is offered (no English F5), non-commercial. Clips are cut near 11 s on GPU, 5 s on CPU, with no warning. Arabic examples not checked by a native speaker. |
| `zipvoice` | ZipVoice | Clone | `/audiocpp-ui/zipvoice` | 527 | Uses the app's shared eSpeak on Windows since the platform fix; not run, so English and mixed text are unconfirmed. |
| `m5_tts` | M5-TTS | Clone | `/audiocpp-ui/m5_tts` | 953 | Transcript is required but the platform says "optional" (the page requires it). German, French, Japanese and Korean text is not normalised. License not stated. |
| `sopro_tts` | Sopro V2 Turbo | Clone | `/audiocpp-ui/sopro_tts` | 302 | Slider ranges chosen by hand (the spec gives no defaults). Min duration below max is stated, not enforced. |
| `moss_tts_nano` | MOSS-TTS-Nano | Speak | `/audiocpp-ui/moss_tts_nano` | 184 | Upstream says q8_0 can drift into repetition on CUDA/HIP; the platform sets neither workaround. No streaming playback. |
| `vieneu_v3_turbo` | VieNeu-TTS v3 Turbo | Clone | `/audiocpp-ui/vieneu_v3_turbo` | 179 | **Takes phonemes only** (no sea-g2p library or dictionary). A matching voice needs a speaker embedding made with the Python package. |
| `voxmel_tts` | VoxMel | Speak or clone | `/audiocpp-ui/voxmel_tts` | 1379 | Cloning needs the transcript but the platform says "optional" (the page requires it). |
| `voxcpm1` | VoxCPM1 | Speak | `/audiocpp-ui/voxcpm1` | 808 | Cloning quality with a clip and no transcript is unknown (the page warns). |
| `audio8_tts` | Audio8 TTS | Speak | `/audiocpp-ui/audio8_tts` | 1363 | Several references need server-side paths: hidden. A clip without a transcript is unverified. |
| `outetts` | Llama-OuteTTS 1.0 | Speak | `/audiocpp-ui/outetts` | 2889 | **Cloning may fail:** it is not confirmed that the third-party GGUF holds the forced aligner. Model limit is 20 s of reference, the browser sends up to 30 s. Non-commercial. |
| `miotts` | MioTTS | Clone | `/audiocpp-ui/miotts` | 2095 | **Likely will not run:** the separate MioCodec model is not installed or passed to it. Best-of-N needs Qwen3-ASR: hidden. |

## Across the group (outside these files)

- A speech model that cannot work without a reference clip does not block Generate: the status has no flag for it (`needs_reference` is only for voice conversion) and the kit has none. Several studios add the blocker themselves.
- The platform marks a transcript "optional" for models whose cloning needs it (M5-TTS, VoxMel, OuteTTS).
- The hand-written entries (`pocket-tts-en`, and by the same code `kokoro-82m`) carry no options or languages. In the Kokoro studio (the reference one, not part of this group) the "Delivery" card would then be empty.
- The kit's text and transcript boxes have no text direction, for right-to-left languages.

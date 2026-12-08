# audio.cpp studios: built-in voices (group `preset`)

14 studios, one file each in `frontend/src/audiocpp-ui/families/`, shared parts in `frontend/src/audiocpp-ui/shared/preset.tsx`.

**Nothing here was run.** No type-check, tests, dev server or browser check, and no model was downloaded. Pages were written from
`models.generated.json` and the audio.cpp v0.9.6 docs.

| Family | Title | Views | Route | Size | Issues |
|---|---|---|---|---:|---|
| `kitten_tts` | KittenTTS Mini | Speak, Long read | `/audiocpp-ui/kitten_tts` | 288 MB | Needs eSpeak-ng. The 8 `expr-voice-*` ids cannot be picked. Female/male grouping follows the upstream alias mapping, not the audio.cpp docs. |
| `kitten_tts2` | Kitten TTS 2 | Preset voices, Clone a voice | `/audiocpp-ui/kitten_tts2` | 3188 MB | Only the 47 listed voices; the other `voice_id` presets (scenario voices, Dutch, Japanese, Korean ...) cannot be picked. The spec says the clip's transcript is optional, the docs say cloning needs it (the page requires it). Expression tags are mentioned but not listed, so no tag buttons. |
| `supertonic` | Supertonic 3 | Speak | `/audiocpp-ui/supertonic` | 433 MB | Language is not a request option, so no language picker. No upstream doc found; the page rests on the spec. |
| `piper_tts` | Piper TTS | Read aloud | `/audiocpp-ui/piper_tts` | 59 MB | Needs eSpeak-ng. Only the English Lessac voice is offered. |
| `sanotts` | sanoTTS Nano | Speak | `/audiocpp-ui/sanotts` | 1 MB | Needs eSpeak-ng. Only English heart-nano is offered; the other voices and 13 languages are separate packages. |
| `soprano_tts` | Soprano | Speak | `/audiocpp-ui/soprano_tts` | 117 MB | Chunk size is only a session option, which the platform does not send. The docs warn end-of-speech detection is unreliable at low temperature. |
| `inflect_v2` | Inflect Micro v2 | Speak | `/audiocpp-ui/inflect_v2` | 68 MB | Needs eSpeak-ng. Upstream has not validated Vulkan, which is the build installed here. |
| `gradium_phonon` | Gradium Phonon | Speak | `/audiocpp-ui/gradium_phonon` | 81 MB | Extra voices are files the page cannot add. The spec says temperature, seed and end-of-speech settings are captured when the session is prepared, so a change may not apply on a running server. |
| `tiny_voca` | tiny-voca | Speak, Pronunciation | `/audiocpp-ui/tiny_voca` | 22 MB | The phoneme builder uses standard CMUdict symbols; the docs only show the `{HH AH0 L OW1}` form. |
| `voxtral_tts` | Voxtral 4B TTS | Speak | `/audiocpp-ui/voxtral_tts` | 7658 MB | No cloning; no language option (the voice decides). Non-commercial licence (CC BY-NC 4.0). |
| `magpie_tts` | MagpieTTS Multilingual | Speak | `/audiocpp-ui/magpie_tts` | 1489 MB | No Japanese in this runtime, no cloning. |
| `neutts` | NeuTTS 2E | Speak | `/audiocpp-ui/neutts` | 2876 MB | No speaker traits in the docs, so voices are names only. No cloning; 2048 context tokens. |
| `lfm2_audio` | LFM2.5-Audio | Speak | `/audiocpp-ui/lfm2_audio` | 1737 MB | Text to speech only: the app runs no transcription or speech-to-speech. The Japanese checkpoint is not offered. |
| `lfm3_audio` | LFM3-Audio 2B | Speak | `/audiocpp-ui/lfm3_audio` | 2082 MB | Text to speech only, as above. |

## Platform gaps found (outside the pages)

1. **eSpeak-ng** is only downloaded with the hand-written Kokoro model. `kitten_tts`, `piper_tts`, `sanotts` and `inflect_v2` need it too.
   Their pages show a note unless Kokoro is installed; whether Kokoro's copy works for them is unchecked.
2. **Voices beyond the spec's built-in list:** the speech route always sends a `voice` when the model has a voice list (the default one if
   none is given), and refuses others, so a `voice_id` option naming a further voice has no reliable effect (`kitten_tts`, `kitten_tts2`).
3. **Session options are not configurable**, so a setting that only exists as one (`soprano_tts.text_chunk_size`) cannot be offered.
4. **Example sentences** in other languages (`magpie_tts`, `voxtral_tts`, `lfm3_audio`, `supertonic`) were written for these pages and have
   not been heard or checked by a native speaker.

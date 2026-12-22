# audio.cpp studios: expressive, dialogue and long form (19)

Built 2026-12-08. Every studio is `frontend/src/audiocpp-ui/families/<family>.tsx`; the shared parts (speaker-turn script
editor, sampling and long-text cards, length guess) are in `frontend/src/audiocpp-ui/shared/expressive.tsx`.

**Nothing here was type-checked, opened in a browser or run against a model** (as asked). No model was downloaded.

| Family | Title | Views | Route | Size (MB) | Issues |
|---|---|---|---|---:|---|
| `vibevoice` | VibeVoice | Podcast; Narrator | `/audiocpp-ui/vibevoice` | 3075 | Voices cannot be chosen (upstream `voice_samples` are server paths). Unverified that it runs with none: upstream's test cases always pass them. |
| `moss_ttsd` | MOSS-TTSD | Dialogue | `/audiocpp-ui/moss_ttsd` | 12437 | One clip only, behaviour on a two-speaker script unverified. Docs say cloning is unreliable even upstream. |
| `moss_tts_v15` | MOSS-TTS v1.5 | Clone a voice; Without a clip | `/audiocpp-ui/moss_tts_v15` | 12573 | Unverified whether the target length applies per chunk of a long text. Voice descriptions are followed only loosely. |
| `moss_tts_local` | MOSS-TTS-Local | Speak; Clone a voice; Long form | `/audiocpp-ui/moss_tts_local` | 7164 | No language, pinyin, phoneme or duration control (no request option or documented format). |
| `dramabox` | DramaBox | Scene builder; Free prompt | `/audiocpp-ui/dramabox` | 18065 | No upstream doc: the scene format comes from bench cases; the action and delivery chips are our wording. LTX-2 Community License. |
| `fish_audio` | Fish Audio S2 Pro | Speak; Dialogue | `/audiocpp-ui/fish_audio` | 6025 | No per-speaker voices (`multi_reference_cond`). Docs require the clip's transcript although the spec says optional; the kit's label still reads "optional". |
| `fish_drama3` | Fish Audio Drama 3 | Scene; Single voice | `/audiocpp-ui/fish_drama3` | 23463 | Unlikely to run on an 8 GB GPU: low-VRAM profiles need session options the platform does not set. Vulkan cloning may need one too. |
| `higgs_audio_tts` | Higgs Audio v3 TTS | Speak; Long read | `/audiocpp-ui/higgs_audio_tts` | 4859 | Non-commercial licence. No inline tags documented. |
| `kugelaudio` | KugelAudio 0 Open | Speak; Long form | `/audiocpp-ui/kugelaudio` | 9300 | No cloning: published packages omit the acoustic encoder, **but the platform still flags the model `clone`**. Preset selection through `voice` unverified. |
| `zonos2` | ZONOS2 | Speak and clone; Long form | `/audiocpp-ui/zonos2` | 8411 | No emotion, blending, guidance or text normalization upstream. What each speaking-rate step sounds like is not documented. |
| `zonos3` | ZONOS3-Mini | Speak; Long read | `/audiocpp-ui/zonos3` | 1107 | Reference-codes mode needs a 6.7 GB package that is not offered; preset `.npy` voices cannot be sent. Number spelling depends on the build (unverified). |
| `index_tts2` | IndexTTS2 | Emotion mixer; Describe emotion; Natural | `/audiocpp-ui/index_tts2` | 3465 | Offered package is 2.0, so pronunciation overrides and ja/es/ar stay hidden. Emotion-reference audio cannot be sent. Order of the 8 emotions is from upstream index-tts, not audio.cpp. |
| `glm_tts` | GLM-TTS | Clone and speak | `/audiocpp-ui/glm_tts` | 4905 | Clip and exact transcript both required (page blocks without them). |
| `cosyvoice3` | CosyVoice3 | Clone; Cross-lingual; Instruct | `/audiocpp-ui/cosyvoice3` | 2153 | Instruction suggestions beyond the docs' example are our wording. LoRA not offered. |
| `dots_tts` | DotTTS | Speak and clone; Sound from text | `/audiocpp-ui/dots_tts` | 2825 | "Sound from text" is barely documented. Editing and instruction TTS not offered. |
| `echo_tts` | Echo-TTS | Speak; Dialogue | `/audiocpp-ui/echo_tts` | 2887 | Warns, but does not block, without a clip (untried). Speaker continuity across chunks unverified. Non-commercial. |
| `confucius4_tts` | Confucius4-TTS | Cross-lingual clone; Long read | `/audiocpp-ui/confucius4_tts` | 7813 | No upstream doc (spec only). Does not block without a clip. Its chunk size counts tokens, not characters. |
| `firered_audio` | FireRedAudio | Clone a voice; Design a voice | `/audiocpp-ui/firered_audio` | 13327 | Model loads as server task `tts`; unknown whether voice design runs that way. ASR, understanding and editing not offered. |
| `ming3_audio` | Ming 3.0 Audio | Named voices; Clone a voice | `/audiocpp-ui/ming3_audio` | 19242 | ASR, understanding and speech-to-speech not offered. Docs say long clones can drop words. |

## Gaps that cut across the group

Shared kit (`useRun`), worth one fix:

- It does not require a reference clip for a clone-only speech model. Several pages add their own blocker; others do not.
- A chosen clip and option values carry over between views, so each view has to clear what it must not send.

Platform:

- One reference clip per request, so no per-speaker voices in the dialogue models.
- The speech route sends no input audio, so ASR, editing and speech-to-speech modes of these families are unreachable.
- No way to set session options (needed for low-VRAM profiles and some modes).
- Reference clips are sent as 24 kHz mono, 30 s at most, below what ZONOS3 and Echo-TTS can use.
- A run is capped at 20,000 characters and the relay gives up after 10 minutes, which long-form renders can exceed.

Most of these models are large for the GTX 1070 in this machine; sizes above are download sizes.

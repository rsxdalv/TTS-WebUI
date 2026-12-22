# audio.cpp studios: voice design and instructions (group `design`)

Ten studios, one file each in `frontend/src/audiocpp-ui/families/`, plus the shared parts in
`frontend/src/audiocpp-ui/shared/design.tsx` (voice-description builder, per-tab option pinning).

**Nothing here was type-checked, tested, opened in a browser or run against a model.** No model was downloaded.

| Family | Title | Views | Route | Size | Issues |
|---|---|---|---|---|---|
| `qwen3_tts` | Qwen3-TTS | Clone, Voice design, Preset speakers | `/audiocpp-ui/qwen3_tts` | 2570 MB | Only the Base checkpoint is installable: Voice design and Preset speakers show a note and keep Generate disabled. Base needs the clip's transcript unless voice-only mode is on. |
| `breeze_tts` | BreezeTTS 2 | Design, Clone | `/audiocpp-ui/breeze_tts` | 4844 MB | Docs require the transcript with a clip, the platform marks it optional: the page warns, Generate is not blocked. Non-commercial licence. |
| `voxcpm2` | VoxCPM2 | Design, Clone (optional style), Ultimate clone | `/audiocpp-ui/voxcpm2` | 2818 MB | The `(description)text` syntax comes from upstream's VoxCPM README, untested through audio.cpp (v0.9.6 has no VoxCPM2 doc). Ultimate clone sends one clip as reference only; upstream also passes it as prompt audio. |
| `omnivoice` | OmniVoice | Speak, Clone, Design | `/audiocpp-ui/omnivoice` | 1287 MB | Design traits are from upstream OmniVoice's voice-design doc, unverified in audio.cpp. The spec gives `text_chunk_mode` no values; the page supplies the documented four. |
| `irodori_tts` | Irodori-TTS | Speak, Clone, Design | `/audiocpp-ui/irodori_tts` | 1305 MB | Japanese only. Emoji list is from the model card. The app cuts a reference to 30 s although v4 takes up to 120 s. Speaker embedding files left out (server paths). |
| `ming3_tts` | Ming 3.0 TTS | Speak and clone, Design, Controls, Built-in voices, Dialect | `/audiocpp-ui/ming3_tts` | 2859 MB | Emotion is free text (no labels documented). Unverified that a reference clip works with the levels, emotion and dialect templates. Embedding files left out. |
| `fireredtts3` | FireRedTTS3 | Clone, Voice design | `/audiocpp-ui/fireredtts3` | 3956 MB | Semantic and acoustic edit need input audio, which the speech route cannot send. Transcript marked optional by the platform, listed as a clone input by the docs. Some Chinese trait words and presets are our wording. |
| `maya1` | Maya1 | Design a voice | `/audiocpp-ui/maya1` | 3853 MB (q8), 6373 MB (orig) | Only the four tags in the audio.cpp doc are offered. Accent, timbre and delivery chips are our wording. |
| `auk` | AuK | Design a voice, Clone a voice | `/audiocpp-ui/auk` | 5849 MB | AuK-Flash cannot be selected (needs session options). Audio editing is CLI-only. The "same voice" instruction is from Tencent's cookbook, untested; the length estimate is a rough rule of ours. |
| `plapre` | Plapre 3 | Speak, Clone, Edit | `/audiocpp-ui/plapre` | 1092 MB | Danish. Unverified that the server's `voice` field picks the speaker (docs name `voice_id`). Edit mode untried. Context audio and pronunciation files left out (server paths). |

## Across the group

- **"Use settings" on an earlier take does not restore what a tab holds itself** (description, style, template,
  speaker): `useViewValues` in `shared/design.tsx` overrides those options with the tab's own draft. Affects every
  studio here with tab-held fields.
- **Kit gaps** (worked around inside the studios): no per-tab "why Generate is disabled" reasons, and no hook to
  change the text before it is sent (VoxCPM2 composes it itself).
- **Platform gaps:** the transcript is marked optional for models whose docs need it; no way to pass load or session
  options (AuK-Flash); no input audio on the speech route (editing templates); only one package per family is offered
  (Qwen3's design and preset checkpoints).

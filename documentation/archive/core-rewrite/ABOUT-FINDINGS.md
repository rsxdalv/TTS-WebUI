# Seen while writing the About pages (2026-12-03)

Reported by the 38 research forks and not fixed. Mostly from reading code and model cards: **nothing was run**. Check before acting.
The extensions are separate repositories (`rsxdalv/tts_webui_extension.<name>`).

## Licenses

`extensions.json` says MIT for these. That may be meant as the extension's license, but it reads as the model's:

| package | what the model is under |
|---|---|
| musicgen, f5_tts, seamless_m4t | weights CC BY-NC 4.0 (non-commercial) |
| mars5 | AGPL-3.0, code and weights |
| higgs_v2 | Boson AI's own community license |
| index_tts | bilibili model license |
| songbloom | academic use only (since October 2025) |
| styletts2 | extra condition on the weights (speaker's consent or disclosure) |
| piper_tts | development moved to a GPL-3.0 repository |
| dia, parler_tts | Apache-2.0 |

audio.cpp catalog (the Go platform's data):

- `htdemucs`, `htdemucs_6stems`: listed MIT, commercial "Yes"; the maintainer says the weights' license is unclear, six-stem likely non-commercial.
- `fireredtts3`: commercial "Yes"; the authors' disclaimer limits voice cloning to academic research.
- Habibi-TTS: all marked non-commercial; the ALG, EGY, IRQ, MAR and MSA models are Apache-2.0.
- Piper Lessac: listed MIT; Piper's licensing doc says its training corpus is research only.

## Likely bugs

- `songbloom`: downloads from `CypressYang/SongBloom`, which answers 401, so a fresh install probably fails. `rsxdalv/SongBloom` has the same file names.
- `audio_separator`: `main.py` is mostly a copy of the Parler-TTS extension and loads Parler's feature extractor at import.
- `mms`: language codes are cut to 3 letters, so the 66 entries with a script or dialect suffix likely ask for a missing model. No `uroman`, so Korean, Amharic and others are not romanized.
- `xtts_simple`: `download_models()` asks for `dvae.path` (probably `dvae.pth`) and does not check the HTTP status.
- `openvoice_v2`: passes `model_name_v2=` to a function without that parameter.
- `cosyvoice`: offers the 300M models but loads every choice as `CosyVoice2`; the UI says only English and Chinese.
- `vocos`: the "NPZ (Bark)" tab calls `vocos_npz`, which `main.py` does not seem to expose.
- `demucs`: keeps only the left channel of each stem. `pyrnnoise`: mono output, stereo input likely breaks. `ap_bwe`: stereo array shape looks wrong.
- `whisper`, `seamless_m4t`: hard-coded `cuda:0` (Whisper also `float16`), so probably no CPU use.
- `megatts3`: a partial model download is not retried.
- `riffusion`: the audio input is hidden, and every result overwrites `output.wav`.
- `stable_audio`: the download tab defaults to `audo/stable-audio-open-1.0`, not Stability AI's repository.
- `mimo_audio`: expects weights in `./models/`; no download step was seen.

## The app says something untrue

- `models.ts` and `extensions.json`: Kimi Audio is described as text-to-speech; the extension has no working TTS.
- `models.ts`: Stable Audio has the AudioCraft project link and a description copied from MAGNeT ("non-autoregressive").
- `extensions.json`: SeamlessM4T is filed under text-to-speech; it is a translation model.
- audio.cpp catalog: F5-TTS lists `en, ar` but ships only Arabic checkpoints; IndexTTS promises duration control that is not enabled; VoxCPM1 lists `ja, ko` though trained on Chinese and English.

## Behind upstream or on a copy

- `kitten_tts` installs `kittentts` 0.1.0 (upstream is 0.8 and Kitten TTS 2). `dia` loads the older `Dia-1.6B`.
- Weights from copies, not the maker: resemble-enhance (`rsxdalv`), both OpenVoice (`camenduru`), Parler Large v1 (`ylacombe`), VibeVoice Large (`rsxdalv`).
- `gpt_sovits`: downloads every version's weights; its "trained models" button fetches third-party game-character voices.

## Stale links and text

- Moved or archived upstream: Demucs (`adefossez/demucs`), Vocos (`gemelo-ai`), CosyVoice (`QwenAudio`), ACE-Step (`ACE-Music`), Piper (`OHF-Voice`). GPT-SoVITS points at an old fork.
- Template text left in descriptions or READMEs: megatts3, index_tts, vibevoice, kitten_tts, fireredtts2, pyrnnoise, mimo_audio. `ace_step` has F5-TTS's description.
- Old `extension_*` names in metadata: styletts2, resemble_enhance, kimi_audio, dia, seamless_m4t, rvc, ap_bwe.

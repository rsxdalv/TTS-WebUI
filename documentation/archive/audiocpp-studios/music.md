# audio.cpp studios: music and sound effects

> **Magenta RealTime 3** (added 2026-12-10) is the exception to "none was run": see its section. **YuE2** (added 2026-12-10) is in the last section.

Five studios, written on 2026-12-08. **None was type-checked, opened in a browser or run against a model**; no model was downloaded.
Shared parts: `frontend/src/audiocpp-ui/shared/music.tsx`. Studios: `frontend/src/audiocpp-ui/families/<family>.tsx`.

| Family | Title | Views | Route | Download size | Commit |
|---|---|---|---|---|---|
| `ace_step` | ACE-Step 1.5 | Song, Instrumental | `/audiocpp-ui/ace_step` | Q8_0 5.9 GB, BF16 9.6 GB | `8b83f4b2` |
| `stable_audio` | Stable Audio 3 | Create (follows the variant: music or sound effects) | `/audiocpp-ui/stable_audio` | Medium 3.4 GB, Small Music 1.6 GB, Small SFX 1.6 GB | `719bf11e` |
| `moss_soundeffect` | MOSS-SoundEffect v2 | Sound board | `/audiocpp-ui/moss_soundeffect` | 3.8 GB | `b64e5e94` |
| `minimax_h3` | MiniMax-H3 | Spoken scene, Music, Sound | `/audiocpp-ui/minimax_h3` | 30.9 GB | `318ea49a` |
| `vevo2` | Vevo2 | Speak, Sing | `/audiocpp-ui/vevo2` | 3.1 GB | `2a464ae6` |

## Issues in the platform (not changed here)

1. **MiniMax-H3 will probably not run.** The app lists it as speech and starts it with server task `tts`; audio.cpp's docs run it with task `gen`.
2. **MiniMax-H3 main file.** The app passes `text_encoder_q4_k.gguf` (first in the file list) as the model path; the docs say to pass `dit.gguf`.
3. **No audio input for generation models**, except Magenta RealTime 3 (below). The speech route sends no source audio to any other `music` or `sfx` model, so these are not offered:
   ACE-Step cover, repaint, extract, lego and completing a track (its timbre reference also needs a path on the server); Stable Audio init audio and inpainting.
4. **Vevo2 runs as speech only.** Voice and singing conversion, speech editing, humming or instrument to singing, and melody or style reference clips need audio the speech route cannot send.
5. **Vevo2 has no transcript field.** The app records no `reference_text` for it, so the studio sends the transcript as the `style_ref_text` option.
6. **The generation route's answer is unverified.** `Server.generate` reads the shape of `/v1/tasks/run` from the docs; no music or sound model has been run in this app.

## Notes per model

- **ACE-Step:** the offered default is Q8_0, and the docs say a fully quantised build can sample an unrelated song; the page warns and points to BF16.
  The docs show no lyric section markers, so none are offered.
- **Stable Audio 3:** the spec gives no maximum length; the slider limits (180 s music, 30 s sound effects) are choices of the page.
  The model's own default length is 120 s, so the page starts at 30 s (music) or 8 s (effects).
- **MOSS-SoundEffect:** only the Q8_0 package is offered (upstream also has BF16). Output is 48 kHz mono.
- **MiniMax-H3:** the page sets a 32 by 32 video canvas, as the docs' audio-only command does, and never asks for the video.
- **Vevo2:** the docs warn that zero-shot speech can echo the reference clip's words. Non-commercial licence (CC-BY-NC-ND-4.0).

## Magenta RealTime 3 (`magenta_realtime_3`, `/audiocpp-ui/magenta_realtime_3`)

Plays along with a recording: a track (optional), a style as words or as an example clip (optional) and the part to play, in; 48 kHz stereo instrumental accompaniment out. With no track it makes music from the style (a length is then needed).

- **Not in any audio.cpp release.** The latest, v0.9.8, has no `model_specs/magenta_realtime_3.json`; it is on audio.cpp's `main` branch (commit `7d0b898`, 2026-12-10). The app pins v0.9.6 and runs nothing newer, so the model is in the list and can be installed (Q8_0, 3.4 GB), the studio says plainly that it cannot run yet, and it is kept out of the server's config (a family the server does not know would stop it from starting, with every other model).
  `Model.Engine` (`core/internal/platform/audiocpp/magenta.go`) is the gate. To turn it on: move `pin.go` to a release that has the family, regenerate the two lists from that tag, delete the hand-written `magentaRT3` entry and the hand-written family in `modelsearch/catalog.json` (its `hand_added` note says so).
- **Request shape.** The music route (POST speech) takes `audio` (the track, base64 WAV, up to 48 MiB) and `reference` (the style clip) for this family only; `/v1/tasks/run` gets `audio_base64` and `voice_ref`. The track sets the length, so `duration_sec` with a track is refused here (the server refuses it too). The style text may be empty.
- **Not offered:** the live, streaming use (chunked input, output as it plays). The F16 package (5.4 GB) is in the search page, not in the install list.
- **Python:** the extension lives in its own repository, `rsxdalv/tts_webui_extension.magenta_rt3` (catalog entry `tts_webui_extension.magenta_rt3`): text-prompt music only, JAX on Linux/WSL (run on CPU), MLX on Apple Silicon (not run). No track input: the official code takes a track only on MLX. Details in its README and `magenta-rt3-python-spike.md`.
- **ONNX:** the SpectroStream decoder's neural part converts with jax2onnx and matches JAX; the transformer does not yet. See `magenta-rt3-onnx/magenta-rt3-onnx.md`.
- **About page:** `frontend/public/about-library/magenta-realtime.json` (speed and RAM measured, authors' GPU numbers).

## YuE2 (`yue2`, `/audiocpp-ui/yue2`)

A song from lyrics (the request text, with `[Verse]` / `[Chorus]` marks) and a style prompt (the required option `style`); 48 kHz stereo out. English only per audio.cpp's spec. In audio.cpp v0.9.6, the pinned release. **Never run in this app**: no weights were downloaded; the page was opened against a stubbed status and its request body checked.

- **Install:** Q8_0, about 4.3 GB from `audio-cpp/Yue2-3B-GGUF`. audio.cpp lists the VAE (`yue2_vae_f16`, 255 MB) as a package of its own, so `fixups` (`generated.go`) adds its GGUF to the model's folder; the server is given the main GGUF and reads the VAE and `sidecars/` beside it (read from `src/models/yue2/session.cpp`, not run).
- **Options left out** by the generator: `lyrics` (the request text is the lyrics), `stop_after`, `export_semantic`, `semantic_prefix` (a run that stops early returns no audio), and the server file paths.
- **Length:** there is no duration option; the page cuts a song off with `semantic_max_tokens` (25 a second; the model's own limit is 9000, 6 minutes).
- **Licence:** weights CC BY-NC 4.0 with a permission for individuals and creators to monetize outputs; companies need a licence from the authors.
- **Not offered:** BF16 (6.9 GB) and Q4_0 (2.5 GB) variants, LoRA adapters, ABC score files.
- **Unknown:** speed and peak memory, on Vulkan or CPU in particular. audio.cpp's docs show CUDA runs; one of its reports has a Q4_0 run on an 8 GB card, and a crash when host memory ran out on a long song in v0.9.0.

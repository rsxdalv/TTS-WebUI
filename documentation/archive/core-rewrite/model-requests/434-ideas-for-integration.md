# #434 Ideas for integration

Written 2026-12-07. Mostly read from catalogs on disk, the code, `gh api` (licence, last push, archived) and one Hugging Face lookup. Nothing was run.

## 1. Request

[#434](https://github.com/rsxdalv/TTS-WebUI/issues/434), open, opened 2024-12-28. A task list of 28 projects in five groups (tools, vocoders, VC clients, pitch extractors, other). Not a model request: a reading list. Ticked boxes: UltraSinger, basic-pitch, rvc-cli, Vocos, Retrieval-based-Voice-Conversion-WebUI. Rob's comments: UltraSinger and basic-pitch are good (licence, company, updates, new feature, easy code); **rvc-cli is very low priority** (non-commercial licence so it cannot be integrated directly, RVC already partly in the UI, low popularity). A commenter adds NeuralNote (uses basic-pitch) and YuE (Rob: modified vocos clashes with the real one, 1.75 GB repo clone, needs flash-attention that is hard on Windows).

Other forks cover (not redone here): UltraSinger [#500], basic-pitch [#499], YuE [#498], UVR5 / python-audio-separator [#398], KaraFan [#596], Seed-VC [#593], RVC training [#124, #228], F0/pitch work around those.

## 2. How the items split

Almost none of the 28 is a *model* in the sense of the other requests. By kind:

- **Applications** (Applio, rvc-cli, StemRoller, MISST, UVR GUI): they wrap models we can reach directly (RVC, Demucs, MDX-Net). Nothing to integrate except the model.
- **Libraries / components** (all vocoders, pitch extractors, fairseq, FAISS, ContentVec, audio-slicer): they are already inside the engines that need them (RVC extension, audio.cpp `rvc` and `rosvot` families). As separate pages they would have no user.
- **Real model families**: RVC (served), so-vits-svc, Vocos (served), VITS.

## 3. Coverage table

Legend: **A** audio.cpp family in `core/internal/platform/audiocpp/modelsearch/catalog.json` (152 families; the platform *runs* only tts, sfx, music today, other tasks are "searchable only"). **O** ONNX platform (`core/internal/platform/onnx`): runs only sherpa-onnx TTS kinds `vits` (Piper) and `kitten`; every other sherpa-onnx or Hugging Face entry shows "needs an engine ... that is not built yet". **P** Python extension (`extensions.json`, repos `rsxdalv/tts_webui_extension.*`). Licence and last push are from `gh api` on 2026-12-07.

### Tools

| Item | Kind, licence, last push | A | O | P (ours) | Verdict | Route / action |
|---|---|---|---|---|---|---|
| [UltraSinger](https://github.com/rakuri255/UltraSinger) | app, MIT, 2026-12-03 | no | no | none | NOT SERVED | **Covered by #500.** |
| [basic-pitch](https://github.com/spotify/basic-pitch) | audio to MIDI, Apache-2.0, 2025-11-13 | none for basic-pitch; **`rosvot`** (singing to MIDI, supported, 435 MB, `rosvot_f32`) and `sheetsage2`, `muscriptor` (CC-BY-NC) are other audio-to-MIDI families | basic-pitch ships ONNX/TFLite weights (not checked here), no engine | none | NOT SERVED | **Covered by #499.** Note for that fork: audio.cpp has `rosvot` as an alternative. |
| [Applio](https://github.com/IAHispano/Applio) | RVC training+inference GUI, MIT, 2026-12-06 | `rvc` (vc, experimental, MIT, `rvc_f16` 1.2 GB: HuBERT, RMVPE, optional IVF retrieval, user checkpoints) | HF has many Applio copies (not models) | `rvc` extension (inference) | RVC inference SERVED (Python); **training NOT SERVED**; Applio itself no | Use `rvc` (below). Applio's extra value is training and its voice-model browser; that belongs to #124/#228, so no work here. |
| [rvc-cli](https://github.com/blaisewf/rvc-cli) | CLI, licence NOASSERTION, **archived**, 2025-07-12 | same `rvc` | no | covered by `rvc` | NOT SERVED, **do not add** | Rob already rated it very low priority; archived now, so even less reason. |
| [StemRoller](https://github.com/stemrollerapp/stemroller) | desktop app (stem split), NOASSERTION, 2026-06-30 | `htdemucs`, `htdemucs_6stems` (sep, supported, MIT; q8 59 MB; weights licence "unclear" per ABOUT-FINDINGS) | HF has several htdemucs ONNX repos, no engine | `demucs` extension | Demucs SERVED (Python); app NO | The model is what matters: `demucs` extension today; `htdemucs_q8_0` once audio.cpp "sep" is wired (searchable only now). |
| [MISST](https://github.com/Frikallo/MISST) | Tkinter app on demucs, GPL-3.0, last push 2024-06-17 | as above | as above | as above | NOT SERVED, **do not add** | GPL, old, a GUI over Demucs we already serve. |

### Vocoders

None is a standalone feature; each is a component inside a TTS family. A "vocoder page" has no input users have (a mel spectrogram).

| Item | Licence, push | A | O | P | Verdict | Route / action |
|---|---|---|---|---|---|---|
| [Vocos](https://github.com/gemelo-ai/vocos) (ticked) | MIT, 2026-08-29 | built into `f5_tts`, `soprano_tts`, `sopro_tts`, `zipvoice` (no standalone) | `audiojs/vocos-mel-24khz` ONNX exists on HF, no engine | **`vocos` extension** (pushed 2026-12-01, audio-conversion group) | SERVED (Python) | Done; the zero-gradio notes list a likely bug in its "NPZ (Bark)" tab (ABOUT-FINDINGS.md). The issue's tick is right. |
| [HiFi-GAN](https://github.com/jik876/hifi-gan) | MIT, 2024-07-27 | inside e.g. `xtts_v2` | none standalone | none | NOT SERVED as such | Component. Leave unticked / close as "part of the TTS engines". |
| [BigVGAN](https://github.com/NVIDIA/BigVGAN) | MIT, 2024-09-05 | `confucius4_tts` mentions it | `forkjoin-ai/bigvgan-v2-22khz-80band-256x-onnx` (11 downloads) | none | NOT SERVED | Component; no use without a mel source. |
| [BigVSAN](https://github.com/sony/bigvsan) | MIT, 2025-12-09 | no | no | none | NOT SERVED | Research vocoder, no one asks for it. |
| [vocoders (reppy4620)](https://github.com/reppy4620/vocoders) | MIT, 31 stars | no | no | none | NOT SERVED | Personal experiments; drop. |
| [fishaudio/vocoder](https://github.com/fishaudio/vocoder) | MIT, 2026-11-02 | the codec is inside `fish_audio` (S2 Pro, `fish_audio_s2_pro_q8_0` 6 GB, licence "Fish Audio Research", see **#647**) | no | none | NOT SERVED standalone | Comes with Fish Audio S2; **covered by #647**. |

### VC clients

| Item | Licence, push | A | O | P | Verdict | Route / action |
|---|---|---|---|---|---|---|
| [RVC WebUI](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI) (ticked) | MIT, 2026-08-04, 39k stars | **`rvc`** family: vc, experimental, MIT, `rvc_f16` 1.2 GB, packaged v1/v2 voices, accepts user-supplied RVC checkpoints | `voiceclonnx/rvc`, `ohnoitsaninja/rvc-base-onnx` on HF (tiny), no engine | **`rvc` extension** (pushed 2026-12-01; depends on a fairseq wheel from rsxdalv's releases for py3.10/3.11) | SERVED (Python); audio.cpp = SEARCHABLE ONLY | Today: install the `rvc` extension. Preferred later route per the audio.cpp-first rule: `rvc_f16` once the audio.cpp platform runs task `vc` (AUDIOCPP-ROOT.md package C; today `modelConf.Task` runs tts/sfx/music only). Size: one more task kind in `audiocpp/gen.go`, a vc route taking input audio, a page. The ONNX route does not exist. |
| [so-vits-svc](https://github.com/svc-develop-team/so-vits-svc) | **AGPL-3.0, archived** 2023-11-11, 28k stars | successors in the catalog: `seed_vc` (vc+svc, GPL-3.0, supported), `soulx_singer` (svc + singing synthesis, supported), `vevo2` (CC-BY-NC-ND), `rvc` | no | none | NOT SERVED, **do not add** | Archived and AGPL; singing VC is covered by Seed-VC (**#593**) and SoulX-Singer (**#647**). |
| [Mangio-RVC-Fork](https://github.com/Mangio621/Mangio-RVC-Fork) | MIT, 2023-09-27 | `rvc` | no | none | NOT SERVED, **do not add** | Dead fork (crepe/hybrid training); Applio and RVC cover its features. |
| [VITS](https://github.com/jaywalnut310/vits) | MIT, 2023-12-06 | the architecture behind `piper_tts`, `inflect_v2` (A: **Piper, see #191**) | **runs**: sherpa-onnx `vits` kind (Piper), hundreds of VITS repos on HF with no engine | `mms` extension (VITS-based), `piper_tts` | SERVED as an architecture (Piper voices, MMS) | Original VITS research code has no trained voices to serve; use Piper/MMS voices. |
| [Harmonify](https://huggingface.co/Eempostor/Harmonify) | HF repo, 0 downloads, last change 2024-04-18 | no | no | none | NOT SERVED, **do not add** | Contents are an RVC fork's code (`lib/infer_libs/...`), not a model. |
| [rvc-trainer](https://github.com/thepowerfuldeez/rvc-trainer) | no licence, 13 stars | no | no | `rvc_training` is **planned** in `extensions.json`, repo missing | NOT SERVED, **do not add** | No licence, nobody uses it. Training is #124/#228. |

### Pitch extractors

Embedded in RVC/ROSVOT; no standalone use.

| Item | Licence, push | A | O | P | Verdict | Route / action |
|---|---|---|---|---|---|---|
| [RMVPE](https://github.com/Dream-High/RMVPE) | Apache-2.0, 2024-01-25 | inside `rvc` and `rosvot` | no | inside the `rvc` extension (#265 "add rmvpe" is closed) | SERVED inside RVC | Nothing to do. |
| [torchfcpe / FCPE](https://github.com/CNChTu/FCPE) | MIT, 2025-10-14 | no | `gzivdo/fcpe-onnx`, `tuneperfect/fcpe-onnx` on HF, no engine | none | NOT SERVED | Only useful as an option inside a VC engine. |
| [torchcrepe](https://github.com/maxrmorrison/torchcrepe) | MIT, 2025-05-16 | no | no | pulled in by Python tools that need it | NOT SERVED standalone | Candidate dependency for UltraSinger (**#500**); no page. |
| [anyf0](https://github.com/SoulMelody/anyf0) | MIT, 5 stars | no | no | none | NOT SERVED | Drop. |

### Other

| Item | Licence, push | A | O | P | Verdict | Route / action |
|---|---|---|---|---|---|---|
| [fairseq](https://github.com/facebookresearch/fairseq) | MIT, **archived** 2025-09-30 | no | no | rsxdalv's fairseq wheels power the `rvc` extension (and Bark voice clone, #474) | dependency | Not a feature; the reason RVC's install is fragile. audio.cpp's `rvc` has a native HuBERT, so no fairseq. |
| [FAISS](https://github.com/facebookresearch/faiss) | MIT, 2026-12-04 | `rvc` supports "optional IVF retrieval blending" natively | no | dependency of RVC | dependency | Same. |
| [ContentVec](https://github.com/auspicious3000/contentvec) | MIT, 2023-04-27 | native HuBERT in `rvc` | no | dependency of RVC | dependency | Same. |
| [audio-slicer](https://github.com/openvpi/audio-slicer) | MIT, 2024-06-08 | no | VAD models exist as audio.cpp families (`firered_vad`, `pulsevad`, `smart_turn`) but silence slicing is a 100-line algorithm | none | NOT SERVED | Utility, not a model. Useful inside a training-data prep step (#124) or the audiobook splitter (#191). Not worth a page. |
| [python-audio-separator](https://github.com/karaokenerds/python-audio-separator) | MIT, 2026-12-01 | `bs_roformer`, `mel_band_roformer`, `htdemucs`, `mossformer2`, `tf_gridnet` (sep) | sherpa-onnx lists `UVR-MDX-NET-*`, `UVR_MDXNET_*` (24 assets) and Spleeter 2stems: shown, "needs an engine for source-separation that is not built yet" | `audio_separator` extension (repo pushed 2025-10-31; ABOUT-FINDINGS.md says its `main.py` is mostly a copy of Parler's) | Python extension SERVED but doubtful; others SEARCHABLE ONLY | **Covered by #398 and #596.** |
| [UVR GUI](https://github.com/Anjok07/ultimatevocalremovergui) | MIT, 2026-10-06, 27k stars | as above | as above | as above | see above | **Covered by #398.** |

## 4. What the table says

1. **Served already:** RVC inference and Vocos (both the ticked ones, via Python extensions), Demucs, Piper, VITS-style voices.
2. **Real candidates, each with its own issue:** UltraSinger #500, basic-pitch #499, UVR/separator #398 and #596, Seed-VC #593, SoulX-Singer in #647, RVC training #124/#228. Nothing here needs a new issue.
3. **Do not add** (Rob's own reasoning applies): rvc-cli, MISST, so-vits-svc, Mangio-RVC-Fork, Harmonify, rvc-trainer. Six items, each archived, dead, GPL/AGPL/no licence, or a wrapper over something served.
4. **Components, close as such:** four vocoders, four pitch extractors, fairseq, FAISS, ContentVec, audio-slicer (12 items). They arrive with the engines that need them.
5. **The one structural gap behind this list: the audio.cpp platform runs only tts/sfx/music.** `rvc`, `htdemucs`, `bs_roformer`, `mel_band_roformer`, `rosvot`, `seed_vc`, `soulx_singer` (the audio-conversion half of this list) are all in the catalog and are "searchable only". Wiring one non-TTS task with an audio input (the `sep` and `vc` kinds are the ones this list needs) would move four issues (#398, #593, #596, this one) from Python-only to audio.cpp-first. That is AUDIOCPP-ROOT.md package C; size is medium (platform task kind + audio-in route + page), and it is the one change worth a later wave. Same shape for ONNX: a `sep` engine for the sherpa-onnx MDX/Spleeter models is another route but needs a new runtime kind, so audio.cpp comes first.

## 5. Verified vs not

Read only: `catalog.json` families (names, tasks, status, licences, package sizes), `platforms/onnx/catalog/*.json`, `core/internal/platform/onnx/kinds.go` (`Annotate`: non-TTS sherpa-onnx entries get "needs an engine ... not built yet"), `extensions.json`, licence/push dates via `gh api` and one Hugging Face API call for Harmonify. Not checked: whether the `rvc`, `vocos`, `demucs` extensions install and run today under uv; basic-pitch's ONNX weights; any audio.cpp `sep`/`vc` run.

## 6. Suggested reply to the issue

> This list is mostly components and apps, so a status per line: **done**: RVC inference and Vocos (extensions), Demucs, Piper/VITS voices. **Tracked on their own issues**: UltraSinger #500, basic-pitch #499, UVR / audio-separator #398 and #596, Seed-VC #593, RVC training #124/#228. **Not planned**: rvc-cli (archived, non-commercial), MISST (GPL, wraps Demucs), so-vits-svc (archived, AGPL; Seed-VC and SoulX-Singer replace it), Mangio-RVC-Fork, Harmonify, rvc-trainer. **Components** (HiFi-GAN, BigVGAN, BigVSAN, other vocoders, RMVPE, FCPE, torchcrepe, anyf0, fairseq, FAISS, ContentVec, audio-slicer) come inside the engines that use them and need no page of their own. Closing this as a planning list once the linked issues carry the remaining work.

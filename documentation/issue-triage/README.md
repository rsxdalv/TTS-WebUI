# Issue triage, 2026-12-09

Current state of the open issues: [STATUS-2026-12-22.md](STATUS-2026-12-22.md).

All 67 open issues of rsxdalv/TTS-WebUI, checked by reading code and sources. Nothing was run, posted or closed.
Draft replies and evidence are in the linked report. "Fixed" often means fixed on `main` but not in release v1.5.2: see the row.

| verdict | count |
|---|---|
| fix | 16 |
| add | 5 |
| needs-info | 2 |
| keep | 11 |
| close-fixed | 17 |
| close-obsolete | 4 |
| close-duplicate | 5 |
| close-wontdo | 7 |

## fix

| issue | title | effort | note | report |
|---|---|---|---|---|
| [#795](https://github.com/rsxdalv/TTS-WebUI/issues/795) | Docker: optionally keep config.json and run-time extension installs... | M | Still true and wider: engines (`.venvs`) are now lost on container recreate. Separate blocker found: installs look refused on Docker's port. | [cat-install-project](cat-install-project.md) |
| [#665](https://github.com/rsxdalv/TTS-WebUI/issues/665) | A trial of many TTS options in this program, on Linux | S | Mostly overtaken; CosyVoice partial download and probably Kokoro "Heart" remain. | [cat-install-project](cat-install-project.md) |
| [#624](https://github.com/rsxdalv/TTS-WebUI/issues/624) | Struggling configuring the API between Open-WebUI and TTS-WebUI | S | API fixes are in; Piper works only as hand-typed `piper-tts` and is not in the model or voice lists | [cat-api](cat-api.md) |
| [#602](https://github.com/rsxdalv/TTS-WebUI/issues/602) | trying to run Chatterbox on a M1 Mac | S | Multilingual loader still calls `torch.load` without `map_location`. | [model-chatterbox](model-chatterbox.md) |
| [#601](https://github.com/rsxdalv/TTS-WebUI/issues/601) | OpenAI API + SillyTavern: overlapping audio and network error when... | S | Overlap is in the SillyTavern extension: a new AudioContext per request, never closed | [cat-api](cat-api.md) |
| [#595](https://github.com/rsxdalv/TTS-WebUI/issues/595) | chatterbox Unload model does not free all vram, server still using... | S | A module-level dict keeps the T3 model alive with the default backend. | [model-chatterbox](model-chatterbox.md) |
| [#559](https://github.com/rsxdalv/TTS-WebUI/issues/559) | VibeVoice error : FlashAttention2 not installed | S | Still true: the extension hard-defaults to `flash_attention_2` with the switch hidden | [model-vibevoice](model-vibevoice.md) |
| [#558](https://github.com/rsxdalv/TTS-WebUI/issues/558) | I think chatterbox in tts crash after first generation | S | Default is still `cudagraphs-manual`; the reporter's cure was `eager`. | [model-chatterbox](model-chatterbox.md) |
| [#527](https://github.com/rsxdalv/TTS-WebUI/issues/527) | Add "Unload Model" button to "Stable Audio" extension | S | The published button frees no weights; the fix is written locally but not pushed. | [model-stable-audio-musicgen](model-stable-audio-musicgen.md) |
| [#526](https://github.com/rsxdalv/TTS-WebUI/issues/526) | Simplified Chinese and Japanese tokenizers aren't working properly | S | Kokoro extension does not declare its Japanese / Chinese dependencies. | [cat-longform-languages](cat-longform-languages.md) |
| [#455](https://github.com/rsxdalv/TTS-WebUI/issues/455) | Make a graph about the architecture | S | Only a text diagram exists; the 2025 installer sketch is outdated. | [cat-install-project](cat-install-project.md) |
| [#442](https://github.com/rsxdalv/TTS-WebUI/issues/442) | Automatic index model match mode for RVC | S | Not there; pick the `.index` next to the model inside the RVC extension. | [model-rvc](model-rvc.md) |
| [#437](https://github.com/rsxdalv/TTS-WebUI/issues/437) | Copy button | S | Add paste-to-upload; copying audio to the clipboard is not portable in browsers | [cat-ui](cat-ui.md) |
| [#398](https://github.com/rsxdalv/TTS-WebUI/issues/398) | Add UVR5 again (extension_audio_separator) | S | Roformer/Demucs separation is on main (unreleased); the UVR models still sit behind a stub extension | [model-separation](model-separation.md) |
| [#303](https://github.com/rsxdalv/TTS-WebUI/issues/303) | VRAM is not freed on errors | S | No cleanup after a failed generation; main can stop one engine instead of the whole app | [cat-models-memory](cat-models-memory.md) |
| [#210](https://github.com/rsxdalv/TTS-WebUI/issues/210) | Not speak Italian | S | Italian tokenizer is in the Gradio tab only, missing from the React list. | [cat-longform-languages](cat-longform-languages.md) |

## add

| issue | title | effort | note | report |
|---|---|---|---|---|
| [#609](https://github.com/rsxdalv/TTS-WebUI/issues/609) | Suggest a batch SRT file import feature | M | `srt_tools` only parses SRT to JSON; it never speaks. | [cat-longform-languages](cat-longform-languages.md) |
| [#593](https://github.com/rsxdalv/TTS-WebUI/issues/593) | RVC alternative https://github.com/Plachtaa/seed-vc | S | Installable through audio.cpp on main (unreleased), never run; one real run, then close. | [model-rvc](model-rvc.md) |
| [#590](https://github.com/rsxdalv/TTS-WebUI/issues/590) | Feature Request: VibeVoice-1.5B support via API | S | No API route in either app; an adapter in the extension covers it | [model-vibevoice](model-vibevoice.md) |
| [#499](https://github.com/rsxdalv/TTS-WebUI/issues/499) | add spotify's basic-pitch | S | Not served anywhere; small Apache-2.0 audio-to-MIDI model, and Tools > Synth on `main` already opens `.mid` files | [model-basic-pitch](model-basic-pitch.md) |
| [#498](https://github.com/rsxdalv/TTS-WebUI/issues/498) | adding YuE | M | (low priority) The v1 blockers are gone: audio.cpp runs YuE2 from GGUF, but the app does not offer it yet. | [model-yue](model-yue.md) |

## needs-info

| issue | title | effort | note | report |
|---|---|---|---|---|
| [#546](https://github.com/rsxdalv/TTS-WebUI/issues/546) | Recording directly from gradio crashes | S | React views have a new recorder; Gradio's remains in v1.5.2 and the Gradio view | [cat-ui](cat-ui.md) |
| [#467](https://github.com/rsxdalv/TTS-WebUI/issues/467) | F5-TTS trimming crashes (e5) | S | No body or repro; the code it was filed against has since changed, and nothing was run to confirm either way. | [model-f5-tts](model-f5-tts.md) |

## keep

| issue | title | effort | note | report |
|---|---|---|---|---|
| [#647](https://github.com/rsxdalv/TTS-WebUI/issues/647) | Add: Step_Audio_EditX_TTS, FishAudioS2, SoulX-Singer & StableAudioX | SoulX conversion M, EditX M, AudioX M | (1 of 4 done, unreleased) Fish S2 Pro runs on `main` through audio.cpp; the other three cannot be run from the app. | [model-647-bundle](model-647-bundle.md) |
| [#626](https://github.com/rsxdalv/TTS-WebUI/issues/626) | [FEATURE] add vibevoice-realtime 0.5B model | M | Not served; needs a new Python extension, audio.cpp has only 1.5B / 7B | [model-vibevoice](model-vibevoice.md) |
| [#613](https://github.com/rsxdalv/TTS-WebUI/issues/613) | [FEATURE] Add batch conversion for chatterbox | S | Valid; nothing converts a folder or several files today. | [model-chatterbox](model-chatterbox.md) |
| [#599](https://github.com/rsxdalv/TTS-WebUI/issues/599) | Add silence/pause feature? | M | No `[pause:500]` tag anywhere; only a few engines have a gap-between-chunks setting. | [cat-longform-languages](cat-longform-languages.md) |
| [#568](https://github.com/rsxdalv/TTS-WebUI/issues/568) | How can I just use my own weights. no forced HF downloader? | S (Chatterbox, StyleTTS2), L (all engines) | Cache folder is configurable; those two still cannot load local weights from the UI | [cat-models-memory](cat-models-memory.md) |
| [#507](https://github.com/rsxdalv/TTS-WebUI/issues/507) | Feature requests: Epub/PDF to audio via TTS, Voice Training | L | No book-to-audio feature; three "audiobook" catalog cards point at repos that return 404. | [cat-longform-languages](cat-longform-languages.md) |
| [#500](https://github.com/rsxdalv/TTS-WebUI/issues/500) | add UltraSinger | M-L | The packaging error is fixed upstream; the app still has no UltraSinger, and its torch 2.8 pin clashes with the app's 2.11 | [model-ultrasinger](model-ultrasinger.md) |
| [#488](https://github.com/rsxdalv/TTS-WebUI/issues/488) | Model download enhanced feedback | M | "Loading" is shown, "downloading" is still only in engine output | [cat-models-memory](cat-models-memory.md) |
| [#486](https://github.com/rsxdalv/TTS-WebUI/issues/486) | Add Orpheus TTS | M | Still not served; the related Maya1 already is, so Orpheus is not urgent | [model-orpheus](model-orpheus.md) |
| [#461](https://github.com/rsxdalv/TTS-WebUI/issues/461) | Make model downloader support 'default' models | L | Native engines download at install with sizes stated; Python engines still download on first use | [cat-models-memory](cat-models-memory.md) |
| [#124](https://github.com/rsxdalv/TTS-WebUI/issues/124) | RVC training module | L | No training UI; the catalog entry is "planned" and its repo does not exist. Point to Applio. | [model-rvc](model-rvc.md) |

## close-fixed

| issue | title | effort | note | report |
|---|---|---|---|---|
| [#670](https://github.com/rsxdalv/TTS-WebUI/issues/670) | Huggingface Cache Manager extension broken with huggingface_hub >=... | - | Fixed on main (#748); not in v1.5.2 | [cat-models-memory](cat-models-memory.md) |
| [#652](https://github.com/rsxdalv/TTS-WebUI/issues/652) | Release tagging |  | Tagging works (v1.5.2); the 51 commits since, with the rewrite, are untagged. | [cat-install-project](cat-install-project.md) |
| [#627](https://github.com/rsxdalv/TTS-WebUI/issues/627) | add supertonic model | none | Supertonic 3 runs through audio.cpp on `main`; not in the latest release (v1.5.2) yet | [model-supertonic](model-supertonic.md) |
| [#620](https://github.com/rsxdalv/TTS-WebUI/issues/620) | Chatterbox Audio Conversion error when generating. | - | Fixed the next day in 1b8e51d4; released in v1.5.2. | [model-chatterbox](model-chatterbox.md) |
| [#615](https://github.com/rsxdalv/TTS-WebUI/issues/615) | Feature Request: Maya1-TTS Integration – Open-Source Emotional TTS... | none (OpenAI speech API for audio.cpp: M, separate) | (on `main`, not in a release yet) Served by audio.cpp with its own studio page; not in v1.5.2; not reachable from the OpenAI speech endpoint. | [model-maya1](model-maya1.md) |
| [#598](https://github.com/rsxdalv/TTS-WebUI/issues/598) | Which XTTS is used? | - | The XTTS extension already installs `coqui-tts`, the maintained Idiap fork; the earlier reply said otherwise. | [model-xtts](model-xtts.md) |
| [#588](https://github.com/rsxdalv/TTS-WebUI/issues/588) | Bark Voice Clone not installed or failed to load. | - | Bark now pulls the clone extension as a dependency; the later `np.float_` trace is an old `wandb` in a shared env. | [model-bark](model-bark.md) |
| [#532](https://github.com/rsxdalv/TTS-WebUI/issues/532) | Can't load any model after installing Dia. | - | Dia now installs into its own venv, so it cannot change the main torch / xformers; released since v1.5.0 | [model-dia](model-dia.md) |
| [#528](https://github.com/rsxdalv/TTS-WebUI/issues/528) | Having issues getting tts working with SillyTavern through OpenAI-c... | - | The ffmpeg conversion is gone from the path that failed; no reply to the retest request yet | [cat-api](cat-api.md) |
| [#524](https://github.com/rsxdalv/TTS-WebUI/issues/524) | Hide react tabs for extensions that are not yet installed in gradio ui | - | Done in the Go rewrite; not released (v1.5.2 still has it) | [cat-ui](cat-ui.md) |
| [#474](https://github.com/rsxdalv/TTS-WebUI/issues/474) | GPT Sovits Plugin Breaks Fairseq for RVC and Bark Voice Clone |  | GPT-SoVITS has its own venv, also in v1.5.2; the faulty line is still in the fork. | [model-rvc](model-rvc.md) |
| [#462](https://github.com/rsxdalv/TTS-WebUI/issues/462) | Add plugin choice on first install |  | On main nothing is preinstalled; the user picks every engine. Not in a release yet. | [cat-install-project](cat-install-project.md) |
| [#451](https://github.com/rsxdalv/TTS-WebUI/issues/451) | Zonos TTS support? | none | ZONOS3-Mini and ZONOS2 install through audio.cpp on `main` (not in v1.5.2); do not add v0.1 | [model-zonos](model-zonos.md) |
| [#447](https://github.com/rsxdalv/TTS-WebUI/issues/447) | RVC Audio Conversion on the new UI does not have a microphone input... |  | React input records on main (unreleased); v1.5.2 has the mic only on the Gradio tab. | [model-rvc](model-rvc.md) |
| [#423](https://github.com/rsxdalv/TTS-WebUI/issues/423) | Musicgen Error with numpy > 2 | - | Every MusicGen/MAGNeT package now holds numpy below 2. | [model-stable-audio-musicgen](model-stable-audio-musicgen.md) |
| [#386](https://github.com/rsxdalv/TTS-WebUI/issues/386) | StyleTTS2 NLTK data not downloaded automatically | - | The extension downloads `punkt_tab` before loading the model; shipped in v1.5.2. | [model-styletts2](model-styletts2.md) |
| [#104](https://github.com/rsxdalv/TTS-WebUI/issues/104) | How can I use a Spanish voice? |  | Spanish Bark cloning tokenizer is selectable, released in v1.5.2. | [cat-longform-languages](cat-longform-languages.md) |

## close-obsolete

| issue | title | effort | note | report |
|---|---|---|---|---|
| [#522](https://github.com/rsxdalv/TTS-WebUI/issues/522) | Provide UI for docker users to update the project |  | Docker updates by pulling the image; the image has no `.git` to pull into. | [cat-install-project](cat-install-project.md) |
| [#503](https://github.com/rsxdalv/TTS-WebUI/issues/503) | fix React-to-Gradio proxy not handling authentication | - | The Go rewrite has no Gradio host and no login at all; v1.5.2 stays broken | [cat-ui](cat-ui.md) |
| [#416](https://github.com/rsxdalv/TTS-WebUI/issues/416) | Bug report: Application exits when trying to clone voice in Bark Vo... | - | Never reproduced, silent since 2024-11; likely system Anaconda mixed into the app env. | [model-bark](model-bark.md) |
| [#239](https://github.com/rsxdalv/TTS-WebUI/issues/239) | It doesn't train my voice. | - | A model quality limit, not a bug; reporter said they would retry and never came back. | [model-bark](model-bark.md) |

## close-duplicate

| issue | title | effort | note | report |
|---|---|---|---|---|
| [#562](https://github.com/rsxdalv/TTS-WebUI/issues/562) | vibevoice model download stuck? | - | Not a hang (reporter confirmed); missing progress is #394 / #488 | [model-vibevoice](model-vibevoice.md) |
| [#434](https://github.com/rsxdalv/TTS-WebUI/issues/434) | Ideas for integration |  | A reading list; the real candidates have their own issues. | [cat-install-project](cat-install-project.md) |
| [#394](https://github.com/rsxdalv/TTS-WebUI/issues/394) | Add Progress info about model downloads and generation | - | Fold into 488, adding generation progress and the Docker case | [cat-models-memory](cat-models-memory.md) |
| [#228](https://github.com/rsxdalv/TTS-WebUI/issues/228) | Full RVC (with train) support |  | Same request as #124. | [model-rvc](model-rvc.md) |
| [#191](https://github.com/rsxdalv/TTS-WebUI/issues/191) | Feature Request: Possibility to add Piper and Piper Audiobook export | none to close; audiobook page M | (of #507) Piper is done; the book-to-audio half is the same request as #507. | [model-piper](model-piper.md) |

## close-wontdo

| issue | title | effort | note | report |
|---|---|---|---|---|
| [#596](https://github.com/rsxdalv/TTS-WebUI/issues/596) | Audio Separation with KaraFan | - | KaraFan is a recipe over UVR models, on hold upstream; the same job is covered by separation on main | [model-separation](model-separation.md) |
| [#594](https://github.com/rsxdalv/TTS-WebUI/issues/594) | Add Deepspeed support to XTTS for significant speedup. | S-M if anyone does it | Already labelled "not planned"; the library has the switch, our extension does not pass it. | [model-xtts](model-xtts.md) |
| [#554](https://github.com/rsxdalv/TTS-WebUI/issues/554) | Implement Music AI Studio features without disrupting current project |  | Reference link is a placeholder, never supplied. | [cat-install-project](cat-install-project.md) |
| [#541](https://github.com/rsxdalv/TTS-WebUI/issues/541) | Feture Request: Please add new SOTA in longform and voice cloning k... | (M if added) | The named 1.6B model cannot clone from audio; Kyutai's Pocket TTS can, and is on `origin/main` but not released. | [model-kyutai](model-kyutai.md) |
| [#515](https://github.com/rsxdalv/TTS-WebUI/issues/515) | Feature request: New voice cloning and editing. really good Playdif... | (add would be L) | Upstream is archived, it needs fairseq2 (no Windows build), and no audio.cpp or ONNX version is known. | [model-playdiffusion](model-playdiffusion.md) |
| [#422](https://github.com/rsxdalv/TTS-WebUI/issues/422) | silero-models cpu \ gpu | - | Silero v3 TTS is CC BY-NC-SA; the Piper TTS extension already covers fast CPU TTS, including Russian | [model-silero](model-silero.md) |
| [#225](https://github.com/rsxdalv/TTS-WebUI/issues/225) | Add option to Bark to maintain the same seed for continued generations | (S if done) | Seed is set once per generation; consistent voice is available through the history options. | [model-bark](model-bark.md) |

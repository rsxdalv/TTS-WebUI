# Generation cutover survey: from the decorator stack to host effects

Surveyed 2026-12-22/23. **A** = the decorator stack in each engine (`tts_webui/decorators/*`), **B** = the host applies
the same effects (`tts_webui/generation/`, [PR 815](https://github.com/rsxdalv/TTS-WebUI/pull/815), design note
[GENERATION-EFFECTS.md](GENERATION-EFFECTS.md)). Harness, specs, results and per-repo review notes:
[`scripts/generation_survey/`](../../scripts/generation_survey/README.md). Patches: [`engine-patches/`](engine-patches/README.md).

## Summary

- **30 engines carry the decorator stack** (28 from the list and catalog, plus Orpheus and UltraSinger, added to the
  catalog during the survey), and `audiocraft_mac` imports one helper from it. All 31 have a patch. The other repos that
  could be cloned use none of it, and B changes nothing for them.
- **B can ship without touching any engine.** Every published engine on a B host produced the same files, metadata and
  UI values as before (B_legacy, stubbed).
- **Removing the lines is enough for most, not all.** Where a private decorator, a different model name, a missing
  `dictionarize` or another caller was involved, the patch adds a line or passes data in the result. Two streaming
  engines (Chatterbox, Tortoise) need a host fix first.
- **PR 815 needs fixes before merge**: its two red checks are its own, and it has a generator bug that would lose audio
  as soon as a streaming engine drops its decorators (unmigrated ones are not affected).
- **Release order is the main risk.** A patched engine on a host without B saves nothing and fails, and engines install
  from `@main`.

## Cutover plan

### 1. Fix in PR 815 first

| # | What | Fix |
|---|---|---|
| 1 | Red `lint`: `ruff format` on 4 files the PR adds or edits | `ruff format tts_webui tests conftest.py` with ruff 0.17.8 (run after the other fixes) |
| 2 | Red `build`: `frontend/src/catalog/catalog.test.ts` expects a non-empty decorator list; the PR empties it | `expect(c.decorators).toEqual([])` |
| 3 | A plain generator through `dictionarize` saves **every chunk**; chunks within one second share a folder, so only the last one survives. The old stack saved the joined audio once | In the patch below: the engine declares `@generation(name, accumulate=True)` |
| 4 | `@generation(..., accumulate=True)` behind `dictionarize` saves twice; its chunks lack `metadata` | In the patch below: the boundary skips a function already wrapped; chunks get `metadata` |
| 5 | Metadata key order differs from A: `outputs` moves behind `_source`. The design note says "same key order"; through `dictionarize` it is not | In the patch below |

[`pr815-proposed-fixes.patch`](pr815-proposed-fixes.patch) covers 3 to 5 (`git apply`, 2 files, applies to the PR head).
It is **not applied** to this branch's host code; the harness applies it to a copy for `B_fixed`. With it applied, the
PR's generation tests and the decorator tests pass (26), and `ruff` passes after formatting. The red checks were
reproduced and the fixes for 1 and 2 verified in scratch worktrees
([host notes](../../scripts/generation_survey/notes/host.md)).

Smaller things worth deciding in the same PR, none applied or covered by the patch:

- `TTS_WEBUI_MODEL_IDLE_SECONDS` (opt-in): only the effects call `models.touch()`, so an engine that uses
  `manage_model_state` without them is unloaded even while in use. (Read from the code, not run.)
- `_create_only_filename` crashes on `text=None`; `kwargs.get("text") or ""` fixes Kimi Audio's "Generate Speech",
  broken today too.
- `metadata_extra` can only add or overwrite. That is why MusicGen, Magenta RT, TangoFlux and RVC cannot keep their
  exact JSON order, and Bark relies on `artifacts` running before the JSON is written. `params.setdefault("text",
  result["title"])` in `finish` would give RVC strict parity (tried by the RVC review, not applied).
- A generator engine that is *not* declared `accumulate=True` still saves every chunk. Bark wants that; anyone writing a
  new streaming engine has to know.
- Run as `python main.py`, a patched engine is named `unknown` (the model name comes from the package).

Not from PR 815, but in the way of shipping it: on `main`, `go run ./internal/bundle/mkpayload` (the release build)
fails, because it still lists the removed `engine-repos`.

### 2. Release order

A migrated engine on a host without B runs the whole inference, saves nothing and raises `KeyError: 'metadata'` (or, if
it imports `tts_webui.generation`, does not import at all). Engines come from `git+...@main` (`@simple` for
`xtts_simple`), the engine gets `tts_webui` from the host's install folder, and there is no version gate
(`extension_platform_version` is display only). So:

1. Merge 815 with the fixes, fix `mkpayload`, **cut a core release** (release-binary users only get B that way).
2. Only then push engine patches. Someone who updates an engine but not the app still breaks. If that is not
   acceptable, each engine needs a `try: from tts_webui.generation import with_effects` fallback that keeps the old
   stack until old hosts are dropped (see the host notes).

### 3. Engine order

Unmigrated engines keep working, so this can go one engine at a time, in any order. Suggested:

| Wave | Engines | Why |
|---|---|---|
| 0, canary | `kokoro` | Smallest change, real model matched |
| 1: real model matched | `mms`, `piper_tts`, `parler_tts`, `styletts2`, `vall_e_x`, `openvoice`, `openvoice_v2`, `bark`, `magnet`, `mars5`, `orpheus`, `f5_tts`, `kyutai_tts`, `maha_tts`, `xtts_simple`, `vibevoice` (realtime) | On PR 815 as is, at most the `outputs` position differs. For `f5_tts` also check `openai_tts_api`, which calls `infer_decorated` by name |
| 2: stubbed match only | `dia`, `kimi_audio`, `seamless_m4t`, `ace_step`, `higgs_v2`, `ultrasinger` | Wiring proven; try each on a GPU before release. `ultrasinger` ran for real, but its model does not repeat itself |
| 3: accept a metadata difference | `musicgen`, `rvc`, `magenta_rt3`, `tangoflux` | Same audio and values; key order (and `_source`) differ |
| 4: after the host fix | `chatterbox`, `tortoise_tts` | Without fixes 3 and 4 they save per chunk or twice |
| drop or repair | `audiocraft` (superseded, does not import), `audiocraft_mac` (broken; patch repairs import and hash only) | Owner's call |

Each patch is one `git format-patch` commit against the commit named in its result file. Apply with
**`git am --keep-cr`**: several engines have CRLF files and plain `git am` fails on them.

### 4. Host code to delete afterwards

The constraint: an engine already installed in a venv imports the host modules at import time, so deleting one breaks
every old copy until it is updated. Full inventory with `file:line` in the
[host notes](../../scripts/generation_survey/notes/host.md).

1. **Right after 815** (no engine depends on it): Go decorator support (`extcatalog` decorator half of `Resolve`,
   `TTS_WEBUI_DECORATORS`, `disabled_decorators`, `kind=decorator` lists), the Python `core_bridge/extcatalog.py`, the
   frontend decorator list, the catalog's `decorators` key and the "Decorator Extensions List" entry. Keep tolerating
   the key in users' files. Check the online catalog does not still list Save Ogg (not verified).
2. **After every engine has migrated and old copies are written off or stubbed**: the decorator functions in
   `tts_webui/decorators/*`, then `extensions_loader/decorator_extensions.py` last (nearly every engine imports it). Keeping identity
   stubs under the old import paths avoids `ImportError` in old copies (which then save through B, except `ace_step`,
   `higgs_v2` and direct callers).
3. **Keep**: `dictionarize`, `dictionarize_wraps`, `interruptible`/`InterruptButton`, `save_npz_musicgen`,
   `format_date_for_file` (Bark), and the `_add_filename`/`_add_metadata`/`_save_wav` helpers that `effects.py` imports
   (move them into `generation/` first). `gradio_dict_decorator()` itself has no users and can go now.
4. Separately, not ready: the per-engine unload buttons. Nothing in Go or the frontend calls `/models/unload` yet.

## Decisions for the owner

1. **Old hosts**: release first and accept that "new engine, old app" breaks, or carry a fallback in every engine for a
   while?
2. **Metadata order** for MusicGen, RVC, Magenta RT, TangoFlux: accept (recommended; nothing found reads the order), or
   add a host hook?
3. **Folder names**: the patches keep `valle_x`, `style_tts2`, `piper`, `seamless`, `orpheus_tts`, `tortoise`,
   `openvoice`, `chatterbox-vc`. Or rename to the package names?
4. **API requests**: only F5 saves them today, apparently by accident of which function its adapter picked. Keep
   (patch does), stop, or save for every engine at the harness?
5. **Streaming**: B hashes the whole audio and dates the folder by the first chunk; A hashed only the last chunk and
   dated it by the last. Accept (recommended)?
6. **Higgs v2** never saves UI generations today. Should it start?
7. **Retire** `audiocraft`, `audiocraft_mac`, `bark_legacy`, the `xtts_rvc_ui` catalog entry?

## What was and was not checked

- **Stubbed runs** import the engine, build its tab in real Gradio 5.49.1, call the handler behind the button (and any
  API adapter), and compare WAV bytes, metadata JSON except `date`, key order, folder names, extra files and UI values.
  Model libraries are stand-ins and inference is deterministic noise. They prove the wiring, not the model.
- **Real runs** used CPU only. "not run" says why.
- Not checked anywhere: the Go core starting a patched engine, the React pages, Windows, macOS, any GPU. A browser was
  used only in individual reviews (their notes say so).
- Engine heads are the ones of 2026-12-22/23; each result file records the commit.

## Results for the decorator engines

A is the published engine on `main` before PR 815. B_plain is the engine with the decorator lines removed and nothing
else; B_patch is the proposed patch on PR 815 as it is; B_fixed is the patch on PR 815 plus
[`pr815-proposed-fixes.patch`](pr815-proposed-fixes.patch). **All A/B columns under "Stubbed" prove the wiring, not the
model.** ¹ the only difference is where `"outputs": null` sits in the metadata JSON.

| Engine | Stubbed: A import | A callable | B_legacy | B_plain | B_patch | B_fixed | Real: import | Real: generated | Real: B matches A |
|---|---|---|---|---|---|---|---|---|---|
| ace_step | yes | 6/6 | yes | fails 6/6 | yes | yes | yes | not run: ~8.3 GB model | - (real libraries with a fake pipeline: yes) |
| audiocraft | yes | 8/8 | yes | **no** | **no** | **no** | install yes; package does **not** import | with stand-ins: yes | audio yes; metadata gains `_source`, order differs |
| audiocraft_mac | yes | 3/3 | yes | yes² | yes | yes | published: **no** | not run: Apple hardware (needs xformers elsewhere) | - |
| bark | yes | 6/6 | yes | fails 5/6 | yes | yes | yes | yes | yes (small models, CPU) |
| chatterbox | yes | 8/8 | yes | **no** | **no** | **no** | yes | yes (English) | with fixes: TTS and stream audio yes; VC is unseeded, A does not repeat either |
| dia | yes | 2/2 | yes | order¹ | order¹ | yes | yes | not run: 6.4 GB model | - |
| f5_tts | yes | 8/8 | yes | **no** | order¹ | yes | yes | yes | yes |
| higgs_v2 | yes | 6/6 | yes | yes² | yes | yes | yes (`whisper` missing) | not run: 3B model | - |
| kimi_audio | yes | 6/6 | yes | order¹ | order¹ | yes | yes, Python 3.10 only | not run: CPU load fails; 7B model | - |
| kokoro | yes | 6/6 | yes | order¹ | order¹ | yes | yes | yes | yes |
| kyutai_tts | yes | 5/5 | yes | order¹ | order¹ | yes | yes | yes (0.75B) | yes |
| magenta_rt3 | yes | 3/3 | yes | **no** | **no** | **no** | yes (py3.12) | not run: 10.9 GB, 11.5 GiB RAM | - |
| magnet | yes | 2/2 | yes | **no** | order¹ | yes | yes | yes | yes (reduced decoding steps) |
| maha_tts | yes | 4/4 | yes | order¹ | order¹ | yes | yes (torch 2.11; 2.16 cannot load) | yes (~37 min per sentence) | yes |
| mars5 | yes | 2/2 | yes | order¹ | order¹ | yes | yes | yes | yes |
| mms | yes | 4/4 | yes | order¹ | order¹ | yes | yes | yes | yes |
| musicgen | yes | 4/4 | yes | **no** | **no** | **no** | yes | yes (`musicgen-small`) | audio and tokens yes; metadata gains `_source`, order differs |
| openvoice | yes | 3/3 | yes | order¹ | order¹ | yes | yes | yes | yes |
| openvoice_v2 | yes | 4/4 | yes | **no** | order¹ | yes | yes | yes (V2 through a shim) | yes |
| orpheus | yes | 4/4 | yes | **no** | order¹ | yes | yes | yes | yes |
| parler_tts | yes | 2/2 | yes | order¹ | order¹ | yes | yes | yes (mini) | yes |
| piper_tts | yes | 2/2 | yes | **no** | order¹ | yes | yes (CPU onnxruntime) | yes | yes |
| rvc | yes | 3/3 | yes | **no** | **no** | **no** | yes, Python 3.10 only | yes (pretrained weights as voice) | audio yes; `text` key order differs |
| seamless_m4t | yes | 4/4 | yes | **no** | order¹ | yes | yes | not run: 9.2 GB, `cuda:0` hard-coded | - |
| styletts2 | yes | 4/4 | yes | **no** | order¹ | yes | yes | yes | yes |
| tangoflux | yes | 2/2 | yes | **no** | **no** | **no** | installs; upstream import **fails** | no (pyarrow) | - |
| tortoise_tts | yes | 5/5 | yes | **no** | **no** | **no** | yes | yes (one chunk, seed pinned in the spec) | with fixes: yes |
| ultrasinger | yes | 5/5 | yes | yes² | yes | yes | yes | yes (Whisper tiny) | names and metadata yes; the model does not repeat |
| vall_e_x | yes | 5/5 | yes | **no** | order¹ | yes | yes | yes | yes |
| vibevoice | yes | 2/2 | yes | order¹ | order¹ | yes | yes | yes (realtime 0.5B) | yes |
| xtts_simple | yes | 2/2 | yes | order¹ | order¹ | yes | yes | yes (XTTS v2) | yes |

² B_plain says little here: `ultrasinger` builds its stack in code (nothing to strip), and `higgs_v2` and
`audiocraft_mac` never call a decorated function.

`audiocraft` and `audiocraft_mac` do not import as published; their stubbed columns use stand-ins for what is missing.
`openvoice_v2`'s V2 call runs through a shim that drops the argument that makes it fail. `vibevoice` above is the
`realtime/` package (its own catalog entry since `ccea367b`); the root `vibevoice` package has no decorators.

## Breaks only under B

Nothing breaks for an **unpatched** engine on a B host: B_legacy matches A in every engine. These appear once the
decorators go (Kimi Audio's extra seeding, and the streaming bug for any new generator, come with PR 815 itself).

| Engine | What | Patch | Needs |
|---|---|---|---|
| ace_step | Lines cannot just be removed: nothing passes `_type` and there is no `dictionarize`. Patch uses `@generation`. | `ace_step-0001-generation-effects.patch` | 815 |
| audiocraft | Private metadata decorator and `.npz`; patch expresses both as result data. | `audiocraft-0001-generation-effects.patch` | 815 |
| audiocraft_mac | Nothing. Its only system A use is an import of the `.npz` helper. | `audiocraft_mac-0001-generation-effects.patch` | - |
| bark | Removing the lines loses Bark's own metadata and `.npz` (`KeyError: npz_path`). Patch uses `metadata_extra` + `artifacts`. | `bark-0001-generation-effects.patch` | 815 |
| chatterbox | Stream is saved per chunk (twice with the patch on PR 815 as is); `chatterbox-vc` name and batch VC saving lost without the patch. | `chatterbox-0002-generation-effects.patch` | 815 + fixes |
| dia | Key order only. | `dia-0001-generation-effects.patch` | 815 |
| f5_tts | Removing the lines silently stops API requests saving (its adapter **and** `openai_tts_api` call `infer_decorated`). Patch puts `@generation` on that name. | `f5_tts-0002-generation-effects.patch` | 815 |
| higgs_v2 | Nothing: `tts_decorated` is never called. | `higgs_v2-0002-generation-effects.patch` | - (patch deletes dead code) |
| kimi_audio | Speech-to-text calls become seeded and are logged (not saved). | `kimi_audio-0001-generation-effects.patch` | 815 |
| kokoro | Key order only. | `kokoro-0002-generation-effects.patch` | 815 |
| kyutai_tts | Key order only. The wrapper stays (renamed) for the progress bar. | `kyutai_tts-0001-generation-effects.patch` | 815 |
| magenta_rt3 | Private metadata decorator: same values, `_source` added, key order differs. No seed, so do not use `@generation`. | `magenta_rt3-0001-generation-effects.patch` | 815 |
| magnet | Removing the lines loses the tokens `.npz`; patch adds it back as `artifacts`. | `magnet-0001-generation-effects.patch` | 815 |
| maha_tts | Key order only. | `maha_tts-0001-generation-effects.patch` | 815 |
| mars5 | Key order only. | `mars5-0001-generation-effects.patch` | 815 |
| mms | Key order only. | `mms-0001-generation-effects.patch` | 815 |
| musicgen | Private metadata decorator: `_audiocraft_version` and `models` move to the end of the JSON. | `musicgen-0001-generation-effects.patch` | 815 |
| openvoice | Key order only. | `openvoice-0001-generation-effects.patch` | 815 |
| openvoice_v2 | V1 saves as `openvoice`: without the override its folders move to `openvoice_v2`. | `openvoice_v2-0001-generation-effects.patch` | 815 |
| orpheus | Model name is `orpheus_tts`, not the package name. | `orpheus-0001-generation-effects.patch` | 815 |
| parler_tts | Key order only. Plain `tts` needs `**kwargs`. | `parler_tts-0001-generation-effects.patch` | 815 |
| piper_tts | Model name is `piper`. | `piper_tts-0001-generation-effects.patch` | 815 |
| rvc | Private title decorator becomes `title`; `metadata.text` cannot keep its position. | `rvc-0001-generation-effects.patch` | 815 |
| seamless_m4t | Model name is `seamless`. | `seamless_m4t-0001-generation-effects.patch` | 815 |
| styletts2 | Model name is `style_tts2`. | `styletts2-0002-generation-effects.patch` | 815 |
| tangoflux | Private metadata decorator: same values, `_source` added, key order differs. | `tangoflux-0001-generation-effects.patch` | 815 |
| tortoise_tts | Saves every chunk instead of the joined audio; model name is `tortoise`. | `tortoise_tts-0001-generation-effects.patch` | 815 + fixes |
| ultrasinger | Stack is built in code; private "place song" step becomes a plain call. Extra console parameter block per call. | `ultrasinger-0001-generation-effects.patch` | 815 |
| vall_e_x | Model name is `valle_x`. | `vall_e_x-0002-generation-effects.patch` | 815 |
| vibevoice | Key order only. | `vibevoice-0001-generation-effects.patch` | 815 |
| xtts_simple | Key order only. | `xtts_simple-0001-generation-effects.patch` | 815 |

Every patched engine also breaks on a host **without** PR 815: see the release order below.

## Already broken under A

Found while surveying; none of it is caused by the cutover, and no patch fixes it except where noted
(`audiocraft_mac`'s patch repairs its import and hash). Some were reproduced, some only read from the code: the
notes file of each engine says which.

| Engine | Broken today |
|---|---|
| ace_step | Load button calls a method that does not exist; Retake drops the original seeds; Repaint/Edit/Extend ignore the chosen format |
| audiocraft | Does not import: `tts_webui.history_tab` is gone. No model builds on CPU with current xformers. Superseded by `musicgen` + `magnet`, not in the catalog |
| audiocraft_mac | Import fails (`history_tab`); `audio_array_to_sha256` binds the module, so every generation raises; the forked library still imports its old name |
| bark | The joined long result's `.npz`/hash cover only the last piece; a failed model load is never retried |
| chatterbox | OpenAI API without `params.device` fails on non-CUDA machines; empty chunked stream raises; stream `hash` covers the last chunk only |
| dia | Audio prompt fails on a fresh install (`torchcodec` undeclared) |
| f5_tts | Empty text raises and leaves an empty folder; Multi-Style ignores the model choice; the NFE slider does nothing |
| higgs_v2 | UI generations are **never saved** (History stays empty); computed CPU/MPS device is ignored; Whisper failure silently drops the reference voice |
| kimi_audio | "Generate Speech" generates, then crashes on the hidden textbox's `null` (native Gradio); detokenizer not in the model cache key; cp311/cp312 wheels 404 |
| kokoro | torch 2.16 cannot generate; changing model or device after first load keeps the first; unload keeps a reference |
| kyutai_tts | API requests are not seeded or saved |
| magenta_rt3 | The app cannot install it (no `python` in the catalog entry, needs >=3.12); its `/api/gradio` routes are not registered |
| magnet | Both React pages send span arrangement `overlap`, which the engine does not accept |
| maha_tts | torch 2.16 cannot load the vocoder; explicit cpu/cuda device expression is wrong; voices endpoint raises; first generation after load ignores the seed |
| mars5 | Generate without a reference clip fails with no useful message |
| mms | API cannot choose a language (duplicate keyword, HTTP 500); language codes cut to 3 letters |
| musicgen | Nothing that stops generation |
| openvoice | Fixed temp paths collide between concurrent calls |
| openvoice_v2 | **V2 always fails** (`model_name_v2` TypeError), also after V1 (cache key); V1 never detects the language |
| orpheus | Progress bar never shows; folder names keep `<>` from emotion tags |
| parler_tts | Fetches from Hugging Face at import; attention/compile changes ignored until unload |
| piper_tts | The seed has no effect on the audio; UI build fails offline |
| rvc | The cp311 fairseq wheel does not import; torch is unpinned and 2.16 breaks it; Convert with no model raises |
| seamless_m4t | Processor fails to load with only declared deps (`tiktoken`); audio-to-speech passes `audios=`, rejected by transformers 5 |
| styletts2 | Diffusion Steps = 1 raises NaN |
| tangoflux | A fresh install cannot generate (pyarrow 27 needs NumPy 2, engine pins <2); seed -1 is a fixed seed |
| tortoise_tts | The UI seed has no effect; untouched voice menu makes Generate fail; empty text raises; `generator_save_each` raises |
| ultrasinger | Behind an HTTP proxy, current nltk refuses whisperx's `punkt_tab` download |
| vall_e_x | English preview and long modes need `punkt_tab`; unload frees nothing |
| vibevoice | Root package: an empty `voices/vibevoice` folder stops the tabs building |
| xtts_simple | The default model choice cannot generate (wrong path); a 404 page is saved as `dvae.path` |

## Every repo asked for

`listed` = in the task's list, `catalog` = only in `extensions.json`, `extra` = found by search, `new` = added to
the catalog while the survey ran. "Missing" means GitHub asked for credentials: no such public repository at
`rsxdalv`. Repos without system A were not run. Generator and adapter detail per engine is in `static.json`.

| Repo | From | Clone | System A | Reaches the UI by | API adapter | Outcome / remark |
|---|---|---|---|---|---|---|
| ap_bwe | listed | cloned | no | direct `.click` |  | Likely wrong stereo shape. |
| dia | listed | cloned | yes | dictionarize |  | see the tables above |
| foundation1 | listed | cloned | no | other / none |  | Library UI; saves to `outputs-rvc/`. |
| kimi_audio | listed | cloned | yes | dictionarize |  | see the tables above |
| xtts_ft_demo | listed | cloned | no | direct `.click` |  | Replaces `sys.stdout` for the process. |
| audio_separator | listed | cloned | no | direct `.click` |  | Saves its own files. |
| dramabox | listed | cloned | no | direct `.click` | yes | Broken: in-process API gets a tuple. |
| mimo_audio | listed | cloned | no | direct `.click` |  | Broken: error paths return 2 values for 3 outputs. |
| demucs | listed | cloned | no | direct `.click` |  | No saving. |
| fireredtts2 | listed | cloned | no | direct `.click` | yes | Broken: in-process API gets a tuple. `tts_decorated` is a bare passthrough. |
| riffusion | listed | cloned | no | direct `.click` |  | - |
| gpt_sovits | listed | cloned | no | direct `.click` |  | Generator. |
| songbloom | listed | cloned | no | direct `.click` |  | - |
| higgs_v2 | listed | cloned | yes | direct `.click` | yes | see the tables above |
| pyrnnoise | listed | cloned | no | direct `.click` |  | Likely stereo resampling bug. |
| index_tts | listed | cloned | no | other / none |  | Saves to `outputs-rvc/`. |
| resemble_enhance | listed | cloned | no | direct `.click` |  | - |
| kitten_tts | listed | cloned | no | direct `.click` | yes | Broken: in-process API gets a tuple. |
| rvc | listed | cloned | yes | dictionarize |  | see the tables above |
| vocos | listed | cloned | no | direct `.click` |  | - |
| maha_tts | listed | cloned | yes | dictionarize | yes | see the tables above |
| mars5 | listed | cloned | yes | dictionarize |  | see the tables above |
| megatts3 | listed | cloned | no | direct `.click` | yes | Broken: in-process API gets bytes. `tts_decorated` is a bare passthrough. |
| omnivoice | listed | cloned | no | other / none | yes | - |
| openvoice | listed | cloned | yes | dictionarize |  | see the tables above |
| openvoice_v2 | listed | cloned | yes | dictionarize |  | see the tables above |
| parler_tts | listed | cloned | yes | dictionarize | yes | see the tables above |
| piper_tts | listed | cloned | yes | dictionarize | yes | see the tables above |
| seamless_m4t | listed | cloned | yes | dictionarize |  | see the tables above |
| styletts2 | listed | cloned | yes | dictionarize | yes | see the tables above |
| vibevoice | listed | cloned | yes | dictionarize | yes | see the tables above |
| vox_cpm | listed | cloned | no | direct `.click` |  | Broken: imports the removed `extensions.builtin.extension_whisper`. |
| xtts_rvc_ui | listed | cloned | `simple` branch only | direct `.click` |  | `main` branch: no decorators, catalog entry looks broken. The `simple` branch is `xtts_simple` above. |
| cosyvoice | listed | cloned | no | direct `.click` |  | `CosyVoice-300M*` choices likely fail to load. |
| audiocraft_mac | listed | cloned | helper import only | direct `.click` |  | see the tables above |
| ace_step | listed | cloned | yes | direct `.click` |  | see the tables above |
| bark | listed | cloned | yes | dictionarize (generator) |  | see the tables above |
| whisper | listed | cloned | no | direct `.click` |  | Needs a GPU by default. |
| chatterbox | listed | cloned | yes | dictionarize_wraps (generator) | yes | see the tables above |
| f5_tts | listed | cloned | yes | dictionarize | yes | see the tables above |
| kokoro | listed | cloned | yes | dictionarize | yes | see the tables above |
| mms | listed | cloned | yes | dictionarize | yes | see the tables above |
| stable_audio | listed | cloned | no | direct `.click` |  | Saves to `outputs-rvc/Stable Audio`. |
| tortoise_tts | listed | cloned | yes | dictionarize_wraps (generator) |  | see the tables above |
| vall_e_x | listed | cloned | yes | dictionarize | yes | see the tables above |
| acestep15 | listed | cloned | no | other / none |  | Upstream UI, saves its own files. |
| audiobook_generator | listed | missing | - | - | - | in the catalog's `planned` list |
| bark_legacy | listed | missing at `rsxdalv`, cloned from `TTS-WebUI` | no | direct `.click` |  | Only found under the `TTS-WebUI` organisation. Broken: imports `history_tab`. Saves its own layout. |
| audiocraft | listed | cloned | yes | dictionarize |  | see the tables above |
| bark_voice_clone | listed | cloned | no | direct `.click` |  | Writes `.npz`; needs the bark package. |
| audiocraft_plus | listed | cloned | no | direct `.click` |  | Saves its own files. Broken: pins Gradio 4; listed in `extensions.broken.json`. |
| cuda_toolkit | listed | cloned | no | direct `.click` |  | Tool. |
| ebook2audiobook | listed | missing | - | - | - | in the catalog's `planned` list |
| epub2tts | listed | missing | - | - | - | in the catalog's `planned` list |
| log_viewer | listed | cloned | no | direct `.click` |  | Tool. |
| openai_tts_api | listed | cloned | no | direct `.click` |  | No decorators of its own; calls F5's decorated function (see above). |
| pip_install_ui | listed | cloned | no | direct `.click` |  | Broken: imports the deleted `tts_webui.utils.pip_install`. |
| pyvideotrans_api | listed | cloned | no | direct `.click` |  | Broken: synthesis always says "not installed". |
| rvc_training | listed | missing | - | - | - | Not a repo: `training/` inside `rvc` (in the catalog since `27ed36a0`), no decorators. |
| srt_tools | listed | cloned | no | direct `.click` |  | Generator; saves to `outputs/srt_speech`. |
| extension_decorator_list_tab | listed | missing | - | - | - | not in the catalog |
| extension_list_tab | listed | missing | - | - | - | not in the catalog |
| external_extensions_installer | listed | missing | - | - | - | not in the catalog |
| ffmpeg_metadata | listed | missing | - | - | - | not in the catalog |
| gallery_history | listed | missing | - | - | - | not in the catalog |
| gpu_info | listed | missing | - | - | - | not in the catalog |
| gradio_settings | listed | missing | - | - | - | not in the catalog |
| history_tab | listed | missing | - | - | - | not in the catalog |
| huggingface_cache_manager | listed | missing | - | - | - | In tree as `extensions/builtin/extension_huggingface_cache_manager`. |
| pip_list | listed | missing | - | - | - | not in the catalog |
| model_downloader | listed | missing | - | - | - | not in the catalog |
| model_location | listed | missing | - | - | - | not in the catalog |
| simple_remixer | listed | missing | - | - | - | not in the catalog |
| youtube_tutorials | listed | missing | - | - | - | not in the catalog |
| musicgen | catalog | cloned | yes | dictionarize |  | see the tables above |
| magnet | catalog | cloned | yes | dictionarize |  | see the tables above |
| kyutai_tts | catalog | cloned | yes | dictionarize | yes | see the tables above |
| ace_music_flash | catalog | cloned | no | direct `.click` |  | Saves its own files. |
| tangoflux | catalog | cloned | yes | dictionarize |  | see the tables above |
| magenta_rt3 | catalog | cloned | yes | dictionarize |  | see the tables above |
| mmaudio | catalog | cloned | no | other / none |  | - |
| karafan | catalog | cloned | no | direct `.click` |  | Saves its own folder. |
| playdiffusion | catalog | cloned | no | direct `.click` |  | - |
| kitten_asr | catalog | cloned | no | direct `.click` |  | No audio output. |
| qwen3_tts | extra | cloned | no | direct `.click` | yes | Broken: in-process API gets a tuple; speaker list never loads. |
| voice_manager | extra | cloned | no | direct `.click` |  | Stores uploads only. |
| orpheus | new | cloned | yes | dictionarize | yes | see the tables above |
| ultrasinger | new | cloned | yes | dictionarize |  | see the tables above |
| xtts_simple | catalog | cloned (`xtts_rvc_ui@simple`) | yes | dictionarize | | see the tables above |

## Rerun

```bash
scripts/generation_survey/clone.sh
```

```bash
scripts/generation_survey/setup_env.sh
```

```bash
../venvs/harness/bin/python scripts/generation_survey/run.py --all
```

Details, including real-model runs, in the [harness README](../../scripts/generation_survey/README.md).

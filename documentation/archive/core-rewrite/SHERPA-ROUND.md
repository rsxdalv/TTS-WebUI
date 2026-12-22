# sherpa-onnx integration round: plan and lead prompt

Written 2026-12-08 on `epic/sfx`. Nothing here is built yet. The lead is one cloud session on this branch;
it does section 3 itself, then launches forks (section 4). Counts come from the catalog cache of
2026-11-30 and have grown a little since.

**Goal:** from about 356 runnable sherpa-onnx models (Piper and Kitten) to about 900, by wiring
**families, not models**. About two dozen families cover the whole list.

**Decided by Rob (2026-12-08):** one representative model per family is enough testing, no per-voice tests.
The app wiring and UI are part of the round, done by forks.

## 1. What exists

- `core/internal/platform/onnx/`: runtime **v1.13.8** pinned with sha256 (`pin.go`; Windows x64, CPU).
- `modelcatalog/`: a live list of nine release tags of `k2-fsa/sherpa-onnx` (cached 1 h), 1166 entries.
  Pages `/onnx`, `/onnx-search`.
- Install (`install.go`): only from the `tts-models` release URL, `.tar.bz2`, sha256 required, 1 GB cap.
  The sha256 is GitHub's asset digest **as the request sends it**; the server does not recheck it.
- `kinds.go`: two kinds (`vits` for Piper, `kitten`). `Command` runs `offline-tts` only.
- The v1.13.8 runtime already ships programs for ASR (offline and streaming), VAD, source separation,
  denoising, diarization, audio tagging, language ID, punctuation and keyword spotting.

## 2. Scope

| Shape | Families | Models |
|---|---|---|
| text → audio | Piper fp16 (refused today as untried) | 175 |
| text → audio | other VITS: coqui, mimic3, mms, melo, other (67 have no digest) | 71 |
| text → audio | kokoro 6, matcha 5, zipvoice 4, supertonic 2, pocket 2 | 19 |
| audio → text | streaming 114, NeMo and canary 50, zipformer 35, whisper 18, moonshine 12, wenet 9, paraformer 8, sense-voice 6, long tail 30 | 282 |
| audio → audio | source separation 21, speech enhancement 8 | 29 |
| audio → segments or labels | VAD 6, diarization (segmentation 3 + embeddings 21), tagging 6, language ID 1, keywords 5 | 42 |
| text → text | punctuation | 3 |

**Out:** the 176 hardware-only builds (rk35xx, ascend, qnn), the Hugging Face repos (each needs its own
engine), GPU, runtime v2.x (it broke Kitten and Piper), speaker verification (no program for it seen),
live microphone, offering Linux to users.

**Assumed unless Rob says otherwise:**
- Assets with no digest (210 across the releases) get a sha256 computed once and committed to
  `checksums.json`. That trusts the first download.
- Families that overlap audio.cpp (kokoro, supertonic, pocket, separation) are included anyway.

## 3. Foundation (lead, alone, before any fork)

1. Spawn one trivial fork that repeats a word from this conversation. If forks do not work, stop and say so.
2. `tests/sherpa-validate/`, modelled on `tests/audiocpp-validate/`: unpack
   `sherpa-onnx-v1.13.8-linux-x64-shared.tar.bz2`
   (sha256 `c0bdb7907d3a74bba1d55d22bf4d9fa75586cf1530614ebe88a27b9118e015c4`) into a scratch platform root,
   and run one named model through the real install and run path. Prove it with a Piper voice.
3. Kind registry: one file per family (`kind_<family>.go`) that registers its name, shape, program, asset
   name match, file discovery and arguments. `NeedFor` and `Annotate` read the registry. A family fork then
   adds files and edits nothing shared.
4. `Layout` becomes role → file; existing `entry.json` files still load.
5. One run route per shape, with request and response written down, and the UI shell: its relay in
   `react_ui_backend/core_onnx.go`, its route in `routes.tsx`, its menu entry in `Header.tsx`, an empty page
   file and a typed client. Page and wiring forks then wait on nobody and do not share these files.
6. Install: allow the other release prefixes and `vocoder-models`, bare `.onnx` assets, and a model that
   needs a second asset (matcha vocoder, diarization pair). Take the sha256 from the server's own catalog
   or `checksums.json`, not from the request.
7. Catalog: hide hardware-only builds; stop listing the `*-tn.tar.bz2` text-normalisation archives as voices.
8. `go test ./internal/platform/onnx/...` green, Piper and Kitten unchanged. Commit.

## 4. Forks

All forks share one machine (4 cores, 16 GB, per the docs) and one checkout.

**Wave 1 (20):**
- TTS (6): other VITS with Piper fp16; kokoro; matcha; supertonic; zipvoice; pocket (the last two need a
  reference clip).
- STT (9): whisper; NeMo with canary; zipformer; streaming; moonshine; sense-voice; paraformer; wenet;
  long tail (dolphin, fire-red, funasr-nano, omnilingual, medasr, telespeech, cohere, qwen3, tdnn).
- Others (5): separation; enhancement; VAD; diarization; the transcribe page.

**Wave 2 (12):**
- Families (4): tagging; language ID; keywords; punctuation.
- Pages (4): audio to audio (copy the shape of `pages/audiocppProcess.tsx`); segments and labels; search
  page filters and install for every shape; the speech page (voice names, language, reference clip).
- Wiring (4): model lists and family pickers (`functions/merged.ts`, `mergedOnnx.ts`); History for
  transcripts, stems and labels, with links back to the page that made them; the OpenAI API
  (`/v1/audio/speech`, and `/v1/audio/transcriptions`, which only the Python Whisper serves today);
  an ONNX provider for the MCP capabilities, speech only (`internal/mcp/capability.go`).

**Wave 3 (1):** `go test ./...`, frontend tests, a browser check of each page if the machine has a headless
browser (say so if not), report with a table: family, models offered, representative run, result.

**Rules for every fork**
- One unit. Commit only your own files, with an explicit path list (`git commit -- <paths>`
  after `git add <paths>`), never `-a`, never stash, reset or switch branches.
- A family is done when: a test shows every catalog name of the family matches the kind; the smallest model
  is installed and run with the real binary; the output passes a mechanical check (audio is not silent and
  has a plausible length; a transcript of a known clip has the expected words).
- A page or wiring unit is done when its own tests and the type check of its files pass.
- Wrap model runs and `go test` in `flock /tmp/sherpa.lock`. Delete the model after the check.
- Only your own package's tests. No screenshots, no project-wide checks, no board cards.
- A family that does not run on v1.13.8 stays listed with the error as its `RunNote`. Report it; do not chase it.

## 5. What the round will not prove

- One model per family is run (decided). The rest are offered on the family's evidence.
- Nobody listens to anything; checks are mechanical.
- Cloud runs are Linux. Afterwards, on Windows: one model per shape.
- Licences are mostly not listed upstream.

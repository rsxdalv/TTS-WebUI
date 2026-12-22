# sherpa-onnx family sessions: read this, then work

You wire **one unit** (a model family) of sherpa-onnx into this app. The foundation is built; everything you
need is here, so do not explore the code. Open a file when you copy from it.

```
git fetch origin claude/sherpa-base
git checkout -B claude/sherpa-<unit> origin/claude/sherpa-base
```

(In a local worktree: `git checkout -B claude/sherpa-<unit> claude/sherpa-base`.)

**Your whole change is usually two new files:** `core/internal/platform/onnx/kind_<unit>.go` and
`kind_<unit>_test.go`. Routes, pages, install, checksums, History and the catalog already work from the registry.

## 1. Setup

All paths under `core/internal/platform/onnx/`.

| File | Holds |
|---|---|
| `registry.go` | `Shape`, `Layout` (role → file), `Kind`, `Register`, `RunInput`, `Result`, helpers `FindFile`, `needFiles`, `discoverCommon`, `IsStreaming` |
| `kind_*.go` | one family each: `kitten`, `vits` (Piper), `whisper`, `vad`, `enhancement`, `punctuation` |
| `run.go` | checks a request, writes the input WAV (resampled to the kind's `InputRate`, `Mono`), runs the program, calls `Parse`, collects the files in `in.OutDir` |
| `install.go` | download, sha256, unpack (or a bare `.onnx`), `Needs` dependencies, `entry.json`; 1 GB cap |
| `need.go` | what the catalog says about an asset (`NeedForEntry`, `Annotate`), from the registry |
| `modelcatalog/` | `ParseName` (gives `Entry.Kind`, `Family`, `Language`, `Precision`), committed release lists in `snapshot/<release>.json` with `checksums.json` |
| `testdata/help/` | `--help` of every program of runtime v1.13.8: **the source for option names** |
| `testdata/quick-brown-fox.wav` | 16 kHz mono, "The quick brown fox jumps over the lazy dog." |
| `validate_test.go`, `tests/sherpa-validate/` | real install and run of named assets |

Runtime: sherpa-onnx **v1.13.8**, CPU. Nothing may depend on `api.github.com` (cloud sessions get 403); release
downloads from `github.com` work and the committed lists answer for the catalog. Do not regenerate the snapshot.

### Shapes

| Shape | Input | Output | `RunArgs` / `Parse` |
|---|---|---|---|
| `speech` | text, voice, speed; optional reference clip + text, language | WAV | both optional (default: `--sid`, speed, `--output-filename`, text) |
| `transcribe` | audio | text | both required; `ParseASR` reads the JSON line of both recognizers |
| `process` | audio | WAV files in `in.OutDir` | `RunArgs` required |
| `analyze` | audio | segments and/or labels | both required |
| `punctuate` | text | text | both required |

### The `Kind` fields

`Name` (stored in `entry.json`, never renamed), `Shape`, `Releases`, `Match(entry)`, `Refuse(entry) string`,
`Needs(entry) []Dependency{Role, Release, Name}`, `Program` (full name, `sherpa-onnx-offline`), `ThreadsFlag`
(`""` = `--num-threads`, `"-"` = none), `Discover(dir) (Layout, error)`, `Args(dir, layout)`, `InputRate`, `Mono`,
`MaxSeconds`, `RunArgs(layout, in)`, `Parse(lines, in)`, `Options` (names a request may send, found in
`in.Options`); speech only: `Voices`, `SpeedFlag`, `Reference`, `ReferenceText`, `Languages`, `LanguageFlag`.

A `Dependency` is installed inside the model's folder; `layout[Role]` is its file (bare `.onnx`) or folder.

### A whole kind file, `kind_whisper.go`

```go
func init() {
	Register(Kind{
		Name:       "whisper",
		Shape:      ShapeTranscribe,
		Releases:   []string{"asr-models"},
		Match:      func(e modelcatalog.Entry) bool { return e.Kind == "whisper" && !IsStreaming(e.Name) },
		Refuse:     refuseFP16,
		Program:    "sherpa-onnx-offline",
		InputRate:  16000,
		Mono:       true,
		MaxSeconds: 30,
		Options:    []string{"language", "task"},
		Discover: func(dir string) (Layout, error) {
			l := Layout{}
			for role, pattern := range map[string]string{RoleEncoder: "*-encoder*.onnx", RoleDecoder: "*-decoder*.onnx", RoleTokens: "*tokens.txt"} {
				f, err := FindFile(dir, pattern, true) // true: prefer the int8 build
				if err != nil {
					return nil, err
				}
				l[role] = f
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{
				"--whisper-encoder=" + l.Path(dir, RoleEncoder),
				"--whisper-decoder=" + l.Path(dir, RoleDecoder),
				"--tokens=" + l.Path(dir, RoleTokens),
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			var a []string
			if v := in.Options["language"]; v != "" {
				a = append(a, "--whisper-language="+v)
			}
			if v := in.Options["task"]; v != "" {
				a = append(a, "--whisper-task="+v)
			}
			return append(a, in.Wav)
		},
		Parse: func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}
```

For a variant picked by file name (one kind, two option names) see `kind_vad.go` and `kind_enhancement.go`.

## 2. Commands

Go 1.27.4 (`GOTOOLCHAIN=auto`; the validation script downloads Go on Linux when there is none).

```
cd core && go test ./internal/platform/onnx/...
cd core && go test ./internal/platform/onnx -run TestKindsDoNotOverlap -v     # what each kind takes
bash tests/sherpa-validate/run.sh <asset> [<asset>...]                          # real download and run
```

Read an archive's file list before writing `Discover`:

```
curl -sL <https://github.com/k2-fsa/sherpa-onnx/releases/download/<release>/<asset>> | tar -tj | head -40
```

Validation variables: `ONNX_VALIDATE_WAV`, `ONNX_VALIDATE_TEXT`, `ONNX_VALIDATE_OPTIONS="name=value;..."`,
`ONNX_VALIDATE_KEEP=1`, `VALIDATE_ROOT`.

On Rob's Windows machine: set `GOTMPDIR` to a scratch folder **written with backslashes**.

## 3. Units

Counts are from the committed lists. "Test with" is the smallest asset; use another if it is not typical, and
run one model for **each distinct way of loading** (different options), not each voice or size.

| Unit | Models | Program | Option names | Match | Test with | Watch for |
|---|---|---|---|---|---|---|
| `vits-more` | ~248 (175 are Piper fp16) | `sherpa-onnx-offline-tts` | `--vits-model --vits-tokens --vits-data-dir --vits-lexicon` | extend `kind_vits.go` (yours): coqui, mimic3, mms, melo, `sherpa-onnx-vits-*`; drop `refuseFP16` if fp16 runs | `vits-piper-kk_KZ-iseke-x_low-fp16.tar.bz2` plus one per collection | melo and others need a lexicon, mms has no espeak data; `TestNeedFor` in `ondemand_test.go` expects the old refusals: update those lines |
| `kokoro` | 7 | same | `--kokoro-model --kokoro-voices --kokoro-tokens --kokoro-data-dir --kokoro-lexicon --kokoro-lang --kokoro-length-scale` | `e.Kind == "kokoro"`, and `nabra-*` | `kokoro-int8-en-v0_19.tar.bz2` | multi-language builds need lexicon lists or `--kokoro-lang`; set `Voices`; `TestNeedFor` lists kokoro as refused |
| `matcha` | 5 | same | `--matcha-acoustic-model --matcha-vocoder --matcha-tokens ...` (see help) | `e.Kind == "matcha"` | `matcha-icefall-zh-baker.tar.bz2` and an English one | `Needs` a vocoder from `vocoder-models` (`hifigan_v1/v2/v3.onnx`, `vocos-16khz-univ.onnx`, `vocos-22khz-univ.onnx`); `TestNeedFor` lists matcha as refused |
| `zipvoice` | 4 | same | `--zipvoice-encoder --zipvoice-decoder --zipvoice-tokens --zipvoice-data-dir --zipvoice-lexicon --zipvoice-vocoder` | name contains `zipvoice` | `sherpa-onnx-zipvoice-distill-int8-zh-en-emilia.tar.bz2` | `Reference` and `ReferenceText` true; `Needs` `vocos_24khz.onnx` |
| `supertonic` | 2 | same | `--supertonic-duration-predictor --supertonic-text-encoder --supertonic-vector-estimator --supertonic-vocoder --supertonic-tts-json --supertonic-unicode-indexer --supertonic-voice-style --lang` | name contains `supertonic` | `sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2` | `Languages` + `LanguageFlag: "--lang"` |
| `pocket` | 2 | same | `--pocket-lm-flow --pocket-lm-main --pocket-encoder --pocket-decoder --pocket-text-conditioner --pocket-vocab-json --pocket-token-scores-json` | `e.Kind == "pocket-tts"` | `sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2` | `Reference` true |
| `nemo` | 57 | `sherpa-onnx-offline` | CTC: `--nemo-ctc-model`; transducer: `--encoder --decoder --joiner --model-type=nemo_transducer`; canary: `--canary-encoder --canary-decoder --canary-src-lang --canary-tgt-lang`; all `--tokens` | nemo, parakeet, canary names, not `IsStreaming`, not the tail's | `sherpa-onnx-nemo-ctc-fa-shenava-rizeh-pizeh-v1.0-non-streaming-int8-2026-06-26.tar.bz2` | at least three ways of loading |
| `zipformer` | 39 | `sherpa-onnx-offline` | transducer: `--encoder --decoder --joiner --tokens`; CTC: `--zipformer-ctc-model` | names with `zipformer`, offline only (includes `icefall-asr-zipformer-wenetspeech-*`) | `sherpa-onnx-zipformer-vi-30M-int8-2026-02-09.tar.bz2` | not the audio-tagging or kws ones (other releases) |
| `streaming` | ~106 | `sherpa-onnx` | `--encoder --decoder --joiner`, `--paraformer-encoder --paraformer-decoder`, `--zipformer2-ctc-model`, `--nemo-ctc-model`, `--wenet-ctc-model`, `--t-one-ctc-model`, `--tokens` | `IsStreaming(e.Name)` in `asr-models`, plus `sherpa-onnx-lstm-*` and `sherpa-onnx-conformer-*` (old names that are probably streaming: check) | `sherpa-onnx-nemo-ctc-fa-shenava-rizeh-pizeh-v1.0-streaming-int8-2026-06-26.tar.bz2` and a `streaming-zipformer-en` | the program prints its own format: write the parser from real output |
| `moonshine` | 12 | `sherpa-onnx-offline` | `--moonshine-preprocessor --moonshine-encoder --moonshine-uncached-decoder --moonshine-cached-decoder` or `--moonshine-encoder --moonshine-merged-decoder`; `--tokens` | `e.Kind == "moonshine"` | `sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27.tar.bz2` and an `-en-int8` one | two layouts |
| `sense-voice` | 8 | `sherpa-onnx-offline` | `--sense-voice-model --sense-voice-language --sense-voice-use-itn --tokens` | names starting `sherpa-onnx-sense-voice-` | `sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2` | includes the two `sense-voice-funasr-nano` ones |
| `paraformer` | 8 | `sherpa-onnx-offline` | `--paraformer --tokens` | `paraformer`, offline only | `sherpa-onnx-paraformer-zh-int8-2025-10-07.tar.bz2` | |
| `wenet` | 9 | `sherpa-onnx-offline` | `--wenet-ctc-model --tokens` | `^sherpa-onnx-wenet` or `-wenet-`, offline only | `sherpa-onnx-wenetspeech-wu-u2pp-conformer-ctc-zh-int8-2026-02-03.tar.bz2` | not the zipformer-wenetspeech ones |
| `asr-tail` | ~29 | `sherpa-onnx-offline` | `--dolphin-model`, `--fire-red-asr-encoder/-decoder`, `--funasr-nano-*`, `--omnilingual-asr-model`, `--medasr`, `--telespeech-ctc`, `--cohere-transcribe-*`, `--qwen3-asr-*`, `--tdnn-model` | those words, not starting `sherpa-onnx-sense-voice-`; also `w2v-bert`, `zipa`, `rumble`, `icefall-asr-cv-corpus`, `icefall-asr-multidataset` | `sherpa-onnx-medasr-ctc-en-int8-2025-12-25.tar.bz2`, then one per family | several kinds in one file; 6 are over the 1 GB cap (they show as not runnable) |
| `separation` | 21 | `sherpa-onnx-offline-source-separation` | `--spleeter-vocals --spleeter-accompaniment` or `--uvr-model`; `--input-wav --output-vocals-wav --output-accompaniment-wav` | release `source-separation-models` | `UVR_MDXNET_9482.onnx` and a spleeter | write both outputs into `in.OutDir` and set `Parse` to return `Files` with vocals first; do not set `Mono` |
| `diarization` | 3 | `sherpa-onnx-offline-speaker-diarization` | `--segmentation.pyannote-model --embedding.model --clustering.cluster-threshold --clustering.num-clusters` | release `speaker-segmentation-models` | `sherpa-onnx-pyannote-segmentation-3-0.tar.bz2` | `Needs` an embedding model from `speaker-recongition-models` (spelled so); `ThreadsFlag: "--segmentation.num-threads"`; speaker as `Segment.Label` |
| `tagging` | 6 | `sherpa-onnx-offline-audio-tagging` | `--zipformer-model` or `--ced-model`; `--labels --top-k` | release `audio-tagging-models` | `sherpa-onnx-zipformer-audio-tagging-2024-04-09.tar.bz2` and a ced one | result as `Labels` |
| `kws` | 5 | `sherpa-onnx-keyword-spotter` | `--encoder --decoder --joiner --tokens --keywords-file` | release `kws-models` | `sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20.tar.bz2` | keywords as an `Options` entry; write the file into `in.Dir` from `RunArgs`; the archive has example keyword files |

**Language ID is not a unit.** Its program runs on multilingual Whisper models, which are already transcribe
models; there is no model of its own to wire.

**Already done:** Piper, Kitten, Whisper (18), VAD (6), enhancement (6), punctuation (3).

## 4. Gotchas

- stdout and stderr arrive as one stream, **in a different order on Windows and Linux**. Parse by searching the
  whole output, not by position (see `parsePunctuation`).
- An asset matched by two kinds fails `TestKindsDoNotOverlap`, but only once both are merged: keep your `Match`
  narrow and use the words in the table.
- `Discover` gets the unpacked folder with the archive's top directory removed.
- A link inside an archive fails the install (`fetch.go`); report it, do not change it.
- The page for `process`, `analyze`, `transcribe` sends WAV the browser made; options are not shown on the pages yet.
- Text starting with `-` is refused. Non-ASCII text as a command-line argument on Windows is not checked.

## 5. Rules

- Branch `claude/sherpa-<unit>` from `claude/sherpa-base`. Add your own files; commit only those. Do not touch
  the frontend, shared Go files (except the `TestNeedFor` lines named above), or the snapshot.
- A unit is done when: its test shows which catalog names it matches (count them); one model per way of loading
  passed `tests/sherpa-validate/run.sh`.
- A model that does not run on v1.13.8: keep it listed with the reason (`Refuse`), do not chase it.
- Run only `go test ./internal/platform/onnx/...`. No screenshots, no project-wide checks, no board cards.
- Push and report: unit, models offered, models run for real (and on which OS), what failed, what you did not verify.

# runtime-v2: results

Branch `claude/sherpa-runtime-v2`, from `origin/sherpa-round2-base`. Machine: Linux x64 cloud session (CPU). Downloads from
`github.com/k2-fsa/sherpa-onnx/releases` worked (HTTP 200); `api.github.com` and github.com release *pages* are refused (403), so
nothing here used them.

## Answer in one paragraph

- **w2v-BERT: v2.0.3 has no option for it; v2.0.4 does (`--w2v-bert-ctc`).** v2.0.3 gives the same error as v1.13.8
  (`Expect model type medasr_ctc. Given: 'w2v-bert-ctc'` through `--medasr`, `fire-red-asr-ctc` likewise, the other CTC options
  crash on input shape). The asset therefore now has its own kind `asr-w2v-bert` on a newly pinned engine **v2.0.4**, and it runs.
- **Old ZipVoice layout: v2.0.3 (and 2.0.4) can load it, but not through the app**, so it stays refused, with a better reason. It
  needs `--zipvoice-lexicon=lexicon-en-us.txt`, an asset of `tts-models` that the committed list has no entry or checksum for (a
  dependency needs both), and it cannot read `pinyin.raw`, so there is no Chinese.

## 1. Models run for real

Through `tests/sherpa-validate/run.sh` (the app's own install and run path; the engine v2.0.4 was installed by the app itself):

| asset | OS | result | run seconds | peak memory MB | what was checked |
|---|---|---|---|---|---|
| `sherpa-onnx-w2v-bert-ctc-gl-int8-2026-11-20.tar.bz2` (engine v2.0.4, `--w2v-bert-ctc`) | Linux x64 | ok | 6.25 | 1523 | non-empty transcript of `test_wavs/0.wav` (Galician): "como as plumas dos dinosaurios non teñen un canon ben desenvolvido chamado rakis pero si outras características propias das plumas barbas e e bárbulas os investigadores deduciron que os rakis probablemente representa unha evolución posterior a esas outras características"; the archive's reference is "...chamado raquis ... os investigadores deduciron que o raquis probablemente represente unha evolución posterior...", so it is right apart from spelling variants. The harness only checks that a transcript exists for non-English models: I compared by eye. |

Run **directly with the v2 programs, not through run.sh** (no install path exists for them, see 3); program-reported times, memory not measured:

| asset / files | OS | result | run seconds | what was checked |
|---|---|---|---|---|
| w2v-bert int8 on v2.0.4 `--w2v-bert-ctc`, `test_wavs/1.wav` | Linux x64 | ok | 3.29 | transcript equals the reference apart from "cen por cen" for "100 %" |
| w2v-bert int8 on v2.0.3 with `--medasr`, `--fire-red-asr-ctc`, `--omnilingual-asr-model`, `--dolphin-model`, `--sense-voice-model`, `--paraformer`, `--zipformer-ctc-model`, `--nemo-ctc-model`, `--wenet-ctc-model`, `--tdnn-model` | Linux x64 | all fail: model-type mismatch or `Ort::Exception` on input shape | n/a | v2.0.3 has no way to load it |
| `sherpa-onnx-zipvoice-zh-en-emilia` int8 files (`text_encoder_int8.onnx`, `fm_decoder_int8.onnx`) on v2.0.3, `--zipvoice-lexicon=lexicon-en-us.txt`, `--num-steps=4`, English text, the fox clip as reference | Linux x64 | ok: 2.75 s of audio written | 6.19 | file written, length; **not listened to** |
| same, fp32 files (`text_encoder.onnx`, `fm_decoder.onnx`) | Linux x64 | ok: 2.86 s of audio | 11.98 | same |
| same, without a lexicon | Linux x64 | `Failed to convert prompt text 'hello world' to token IDs` | n/a | |

## 2. Catalog models

- w2v-BERT: the catalog has 1 (`sherpa-onnx-w2v-bert-ctc-gl-int8-2026-11-20`, 688 MB, under the 1 GB cap). It is matched by the new kind
  `asr-w2v-bert` and offered as runnable on engine v2.0.4 (`TestAsrTailMatches` counts it; `asr-medasr` now takes 2, not 3).
- Old ZipVoice: 2 assets (`sherpa-onnx-zipvoice-zh-en-emilia`, `...-distill-zh-en-emilia`), still matched by the `zipvoice` kind and
  **refused**. So of this unit's 3 models, 1 became runnable.

## What changed

- `pin.go`: engine **v2.0.4** pinned. Windows x64 shared-MT (`111d4a47...41bc`, 33,731,595 bytes) and Linux x64 shared (`941e4d26...f4d0`,
  45,551,496 bytes); both digests are those of my downloads, not GitHub's listing. The Linux entry is there only because
  `validate_test.go` can name no second engine; the app still offers Windows. Comment on v2.0.3 corrected (it was "not downloaded or run
  yet"). New constant `runtimeV204`.
- `kind_asr_tail.go`: `asr-w2v-bert` (`--w2v-bert-ctc`, `Engines: v2.0.4`); w2v-bert removed from `asr-medasr` with its refusal.
- `kind_zipvoice.go`: refusal text for the old layout says what was found. No behaviour change.
- Tests (`kind_asr_tail_test.go`, `kind_zipvoice_test.go`, the latter with `TestRuntimeV2HelpMatchesTheKinds`): counts and the new kind.
- `testdata/help-v2/`: `--help` of `sherpa-onnx-offline`, `-offline-tts`, `sherpa-onnx` for v2.0.3 and v2.0.4 (new files, not in the
  row's Owns, but the row asked for them).
- `go test ./internal/platform/onnx/...` passes. `ondemand_test.go` needs **no change** from this unit (`TestNeedFor` does not list w2v-bert).

## 3. What failed or could not be run

- Old ZipVoice through the app: no. `Needs` resolves a second file through the catalog (`Spec`) and needs a sha256; `lexicon-en-us.txt`
  (sha256 `8b67ae54...ef73a`, 6,305,773 bytes, from my download) is in neither `snapshot/tts-models.json` nor `checksums.json`. Fixing it
  takes a snapshot or registry change, which is outside this unit. With that lexicon a future kind would be English only, on engine
  v2.0.3 or v2.0.4, `Args`: `--zipvoice-encoder=text_encoder*.onnx --zipvoice-decoder=fm_decoder*.onnx --zipvoice-tokens --zipvoice-lexicon
  --zipvoice-vocoder` (the archive ships `vocos_24khz.onnx` itself), no `--zipvoice-data-dir` (ignored since v2.0.0).
- Pinned v2.0.3 is still used by no kind. I did not run Kitten or Piper on v2.0.x (the pin comment says they fail there).

## 4. Not verified

- The Windows v2.0.4 archive: pinned by digest only; not downloaded to run, not started on Windows.
- Whether the w2v-BERT result is identical on Windows, and peak memory there (1.5 GB on Linux for a 688 MB archive; no memory limit is set anywhere for it).
- Audio quality of the old ZipVoice output (length only), and its Chinese path.
- w2v-BERT with a long clip or other options (`MaxSeconds` is not set on the kind; the 14 s clip took 6.2 s on this machine).
- That v2.0.4 is the newest release: `releases/download/v2.1.0` is a 404, and the release pages are refused here, so I looked only at v2.0.4. Other kinds were not tried on v2.0.4.

# sherpa-onnx unit `asr-tail`: results

Written from the session's notes after the fact. Nothing was run again for this file.
Runtime sherpa-onnx v1.13.8, CPU. All real runs were on **Linux x64** (cloud container) through
`tests/sherpa-validate/run.sh`. No Windows run.

## 1. Models run for real

| Asset (all `asr-models`, `.tar.bz2`) | Kind | Result | Check |
|---|---|---|---|
| `sherpa-onnx-medasr-ctc-en-int8-2025-12-25` | asr-medasr | ok: "the quick brown fx jumps over the lazy dog." | fox clip, at least 4 of 6 words heard |
| `sherpa-onnx-dolphin-base-ctc-multi-lang-int8-2025-04-02` | asr-dolphin | ok, but only with the archive's Chinese clip (`ONNX_VALIDATE_WAV`); with the English fox clip the text is empty ("no transcript"), a model limit, not a loading fault | any transcript: "对我做了介绍哈那么我想说的是呢大家如果对我的研究感兴趣呢。" |
| `sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12` | asr-omnilingual | ok: "alles hat ein ende nur die wurst hat zwei" | any transcript (the validator used the archive's own German clip; English not heard) |
| `sherpa-onnx-telespeech-ctc-int8-zh-2024-06-04` | asr-telespeech | ok: Chinese text | any transcript (archive clip) |
| `sherpa-onnx-zipa-small-crctc-multi-lang-int8-2026-02-12` | asr-zipa | ok with `ONNX_VALIDATE_WAV` = fox clip: "ðəkwɪkbɹaʊnfɑksdʒʌmpsoʊvə˞ðəleɪzidɔg". Without it the validator fails with `heard "...", 0 of 6 words`, because the output is IPA, not English words | transcript non-empty, read by hand as the right phones |
| `sherpa-onnx-tdnn-yesno` | asr-tdnn | ok: "NNNYNNNY" (first run failed: `Got invalid dimensions for input: x ... Got: 80 Expected: 23`; fixed with `--sample-rate=8000 --feat-dim=23`) | archive clip `0_0_0_1_0_0_0_1.wav`; the answer matches the file name |
| `sherpa-onnx-fire-red-asr2-ctc-zh_en-int8-2026-02-25` | asr-firered-ctc | ok: "昨天是 MOAY TOAY IS礼拜八二 THEAY AFTER TOMORROW是星期三" (some words wrong) | any transcript (archive clip) |
| `sherpa-onnx-fire-red-asr2-zh_en-int8-2026-02-26` | asr-firered | ok: "昨天是 MONDAY TODAY IS礼拜二 THE DAY AFTER TOMORROW是星期三" | any transcript (archive clip) |
| `sherpa-onnx-funasr-nano-int8-2025-12-30` | asr-funasr-nano | ok: "The quick brown fox jumps over the lazy dog." | fox clip, words heard |
| `sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25` | asr-qwen3 | ok: Arabic text | any transcript (archive clip) |
| `sherpa-onnx-rumble-2-flash-int8-2026-12-04` | asr-qwen3 | ok: "The quick brown fox jumps over the lazy dog." (the program adds a "language English." prefix; `Parse` moves it into a label) | fox clip, words heard |
| `icefall-asr-multidataset-pruned_transducer_stateless7-2023-05-04` | asr-icefall | ok: "AFTER EARLY NIGHTFALL THE YELLOW LAMPS WOULD LIGHT UP HERE AND THERE ..." | any transcript (archive clip) |

Also run by hand with the real program, to decide how to list a model: `sherpa-onnx-w2v-bert-ctc-gl-int8-2026-11-20`
with `--zipformer-ctc-model`, `--wenet-ctc-model`, `--nemo-ctc-model`, `--medasr`, `--omnilingual-asr-model`
(all failed, see 3) and rumble with the Qwen3 options (worked).

`go test ./internal/platform/onnx/...` passed (Linux).

## 2. Counts

- Matched by the unit: **31** catalog assets, in 12 kinds (`TestAsrTailMatches` counts them): dolphin 4,
  omnilingual 6, medasr 3 (2 medasr + 1 w2v-bert), telespeech 2, zipa 2, tdnn 1, firered-ctc 1, firered 3,
  funasr-nano 3, qwen3 3 (1 qwen3 + 2 rumble), cohere 1, icefall 2.
- Offered as runnable: **23** = 31 − 6 over the 1 GB cap − 1 w2v-bert (runtime too old) − 1 fp16 build.
  This is worked out from the sizes in the committed list, not read from a run of `Annotate`.
  (`TestKindsDoNotOverlap` prints other, higher per-kind numbers because it does not apply the size cap.)

## 3. What failed or could not be run

- **Over the 1 GB cap (6, match but are not runnable):** `sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01` (1.7 GB),
  `sherpa-onnx-fire-red-asr-large-zh_en-2025-02-16` (1.47 GB), `sherpa-onnx-fire-red-asr-large-zh_en-fp16-2025-02-16` (2.07 GB),
  `sherpa-onnx-funasr-nano-2025-12-30` (1.32 GB), `sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-2025-11-12` (1.24 GB),
  `...-300M-ctc-v2-2026-02-05` (1.24 GB).
- **Runtime too old (1):** `sherpa-onnx-w2v-bert-ctc-gl-int8-2026-11-20`. v1.13.8 has no option for it;
  `--medasr` says "Expect model type medasr_ctc. Given: 'w2v-bert-ctc'", the other CTC options fail on the input
  size or rank. It is listed inside the medasr kind with a `Refuse` reason (a kind that runs nothing would fail
  `TestKindsDoNotOverlap`).
- **fp16 refused, not tried (1):** `sherpa-onnx-funasr-nano-fp16-2025-12-30` (under the cap). The two other fp16
  assets are already over the cap.
- Validator word check fails for models that do not give English words (dolphin, zipa, tdnn); they passed with
  their own clip. Not a model fault.

## 4. Not verified

- Windows (no run at all).
- Never run: Cohere (over the cap, so its `.onnx.data` side file and the language option are untested),
  the non-int8 / fp32 builds of dolphin, medasr, omnilingual, telespeech, zipa and rumble, dolphin small,
  omnilingual 1B and 1B-v2 int8, and the second icefall model (`icefall-asr-cv-corpus-13.0-...`), whose file list
  matches the multidataset one but was not run.
- The six over-cap archives' file layouts were not listed; their `Discover` is a guess from the sibling models.
- Omnilingual, telespeech, qwen3, FireRed and icefall were checked only for a non-empty transcript, not for
  accuracy, and on a clip in the model's own language, not the English fox clip.
- The `language`, `hotwords` and Cohere `language` run options were not exercised on a real run.
- `MaxSeconds` limits chosen (30 s for funasr-nano, qwen3/rumble and cohere, 60 s for FireRed AED) are guesses.

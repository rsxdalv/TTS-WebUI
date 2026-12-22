# sherpa unit `matcha`: results

Runtime sherpa-onnx v1.13.8, CPU. Branch `claude/sherpa-matcha`.

## 1. Models run for real

All on **Linux x64** (cloud container), through `bash tests/sherpa-validate/run.sh <asset>`. Check: the model is
downloaded (sha256 checked), installed by the platform's own code with its vocoder as a dependency, run once, and
the output WAV is not silent and 0.5 to 60 s long. No Windows run.

| Asset | Loads as | Result |
|---|---|---|
| `matcha-icefall-en_US-ljspeech.tar.bz2` | espeak-ng-data only, `vocos-22khz-univ` | ok, 3.53 s, peak 14469 |
| `matcha-icefall-zh-baker.tar.bz2` | lexicon + `phone/date/number.fst`, `vocos-22khz-univ` | ok, 6.89 s, peak 21658 |
| `matcha-icefall-zh-en.tar.bz2` | lexicon + espeak-ng-data + `*-zh.fst`, `vocos-16khz-univ` | ok, 5.03 s, peak 23289 |
| `matcha-tts-fa_en-musa.tar.bz2` | espeak-ng-data only (`model.onnx`), `vocos-22khz-univ` | ok, 8.59 s, peak 24279 |

Unit tests (`go test ./internal/platform/onnx/...`) passed: `TestMatchaTakesFiveModels`,
`TestMatchaDiscoverAndArgs`, `TestKindsDoNotOverlap`.

## 2. Catalog counts

Matches 5 of the committed `tts-models` assets (`e.Kind == "matcha"`): ljspeech, zh-baker, zh-en,
fa_en-khadijah, fa_en-musa. All 5 are offered as runnable (`TestKindsDoNotOverlap` logs 5 runnable, no overlap).

## 3. Failed or not run

Nothing failed. `matcha-tts-fa_en-khadijah.tar.bz2` was not run: its archive has the same layout as musa
(`model.onnx`, `tokens.txt`, espeak-ng-data), which passed.

## 4. Not verified

- Windows.
- `matcha-tts-fa_en-khadijah` by a real run.
- Audio quality, intelligibility, or that the Chinese rule FSTs read numbers, dates and phone numbers correctly
  (the FST arguments were passed in the baker and zh-en runs; only non-silence and length were checked).
- Speed (`--matcha-length-scale`) and speaker options in a real run.
- The vocoder choice is from the sherpa-onnx docs (22 kHz vocos for ljspeech, baker, fa_en; 16 kHz vocos required by
  the zh-en README). The `hifigan_v1/2/3` vocoders were not tried and are not offered.
- `Voices: 1` (all five are single speaker) is from their READMEs, not from a run with `--sid`.

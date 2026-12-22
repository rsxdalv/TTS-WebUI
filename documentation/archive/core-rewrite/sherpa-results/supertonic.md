# sherpa unit `supertonic`: results

Branch `claude/sherpa-supertonic`. Runtime sherpa-onnx v1.13.8, CPU. Written from what was done in the session; nothing was re-run for this file.

## 1. Run for real

Through `tests/sherpa-validate/run.sh` (download, sha256, the app's own install, one run, removal), Linux x64 only. The check: the output WAV is 0.5 to 60 s long and not silent (peak >= 1000). The default text and the first language of the kind's list (`en`) were used.

| Asset | OS | Result |
|---|---|---|
| `sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2` (kind `supertonic`) | Linux x64 | ok: 3.26 s, peak 8916 |
| `sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2` (kind `supertonic-3`) | Linux x64 | ok: 3.26 s, peak 15081 |

Also run by hand with the program (not through the app): v2 with no `--lang`, `--lang=de`, `--lang=fr --sid=9 --speed=1.5`, `--sid=99`; v3 with `--lang=de`. All made audio. Both models printed `Number of speakers: 10`.

## 2. Catalog matches

2 assets match (one per kind: `supertonic` takes the 2026-03-06 one, `supertonic-3` the 2026-05-11 one). 2 are offered as runnable (`TestKindsDoNotOverlap`: 1 runnable each). `go test ./internal/platform/onnx/...` passes.

## 3. Failed or not run

Nothing failed. Nothing was refused, and no asset is over the size cap.

## 4. Not verified

- The runtime does not reject a language outside the model's list: v2 made audio with `--lang=de` without an error. The language lists (v2: en ko es pt fr; v3: 31) come from the model cards and the program's help, not from the runtime.
- Only `en` went through the app's validation run. `fr` and `de` were run by hand, and the audio was not listened to.
- Windows was not run.
- `--sid=99` was accepted by the runtime; out-of-range voices are stopped only by the app's check (0 to 9).
- `--num-steps` is not exposed as an option.
- Speed: `--speed` is sent as a speed (not 1/speed, as the default `SpeedFlag` would); this is covered by a unit test of the arguments, and was run by hand once at 1.5, but speed was not measured.

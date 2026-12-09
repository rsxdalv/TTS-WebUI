# sherpa-onnx round 2: `conformer`

Files: `core/internal/platform/onnx/kind_conformer.go`, `kind_conformer_test.go`. Branch `claude/sherpa-conformer`
(from `origin/sherpa-round2-base`). Linux x64, CPU, runtime v1.13.8.

Release downloads from `github.com/k2-fsa/sherpa-onnx/releases` worked from this machine.

## 1. Models run for real (`tests/sherpa-validate/run.sh`)

All three archives have the same layout (`encoder|decoder|joiner-epoch-99-avg-1[.int8].onnx`, `tokens.txt`), so there
is one way of loading; I ran all three anyway because they differ in language and in the `stateless2` decoder.

| asset | OS | result | run seconds | peak memory MB | what was checked |
|---|---|---|---|---|---|
| sherpa-onnx-conformer-en-2023-03-18.tar.bz2 | Linux x64 | ok | 0.77 | 317 | sha256, install, run on `quick-brown-fox.wav`: "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG" (all words) |
| sherpa-onnx-conformer-zh-2023-05-23.tar.bz2 | Linux x64 | ok | 1.31 | 386 | install, run on a clip from its own archive: non-empty Chinese transcript "对我做了介绍我想说的是大家如果对我的研究感兴趣呢" |
| sherpa-onnx-conformer-zh-stateless2-2023-05-23.tar.bz2 | Linux x64 | ok | 0.82 | 348 | same: identical transcript. The decoder's context size comes from the model metadata, so no extra option was needed |

Load: `sherpa-onnx-offline --encoder --decoder --joiner --tokens`, int8 builds preferred (the archives hold fp32 and
int8 side by side). Layout chosen in all three: int8 encoder/decoder/joiner.

## 2. Catalog count

`Match` is `strings.HasPrefix(name, "sherpa-onnx-conformer-")`, release `asr-models`.
It matches **3** catalog models and offers **3** as runnable (`TestConformerTakesTheOldOfflineOnes` counts them;
it also checks that `sherpa-onnx-streaming-conformer-*` and the NeMo `*-conformer-*` names are not taken).

## 3. Failed or could not be run

Nothing failed. No model of this unit was skipped.

**For the coordinator at merge:** `kind_streaming_test.go:41` (`TestStreamingMatchesTheStreamingAssets`) expects
`sherpa-onnx-conformer-en-2023-03-18.tar.bz2` to have no kind (`""`, "an offline transducer"). With this unit merged it
has kind `conformer`, so that test fails with `kind "conformer", want ""`; I did not edit it (not mine). Change that
map entry to `"conformer"`. It was the only failure in `go test ./internal/platform/onnx/...` on this branch;
`ondemand_test.go` needed no change from this unit.

## 4. Not verified

- Windows (only Linux was run).
- Accuracy beyond the sanity checks above (Chinese transcripts were not compared to the reference text in the
  archive's `test_wavs`); the fp32 builds (only the int8 ones are loaded); the 8 kHz sample in the en archive.
- `TestKindsDoNotOverlap` with all other round-2 units merged: on this branch alone it passes, and the `Match` is a narrow prefix.
- The browser page / HTTP route for these models (covered only by the fake-program `TestConformerRuns`).

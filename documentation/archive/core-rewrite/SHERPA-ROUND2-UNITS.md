# sherpa-onnx round 2: the units

Round 1 (PR #803, #805) wired 947 of the 999 catalog models. This round takes the 52 it skipped. Each unit below is one
cloud session on its own branch `claude/sherpa-<unit>`; read `SHERPA-BRIEF.md` first, then only your row.

Rules for every unit (they come from round 1):

- Edit only the files in **Owns**. Prefix every test helper with the unit's name (`conformerWriteFiles`, not `writeFiles`).
  Do not edit `ondemand_test.go`: if a catalog expectation in `TestNeedFor` changes because your unit lifts a refusal,
  say so in the results file and the coordinator fixes it at merge.
- Run models only through `tests/sherpa-validate/run.sh`. The validation JSON now carries `run_seconds` (the program only)
  and `peak_mem_mb` (Linux): put both in the results table.
- Run only `go test ./internal/platform/onnx/...`.
- Nothing may depend on `api.github.com` (403 from the cloud); release downloads from `github.com` and the committed
  lists in `modelcatalog/snapshot/` work.
- Commit `documentation/archive/core-rewrite/sherpa-results/<unit>.md` before you finish and push to `claude/sherpa-<unit>`.

| Unit | Models | What to do | Owns | Representative models |
|---|---|---|---|---|
| `conformer` | 3 | Old offline transducers (`--encoder --decoder --joiner --tokens`, see `testdata/help/`). New kind; read the archive listing first (the `stateless2` one may differ) | `kind_conformer.go`, its test | `sherpa-onnx-conformer-en-2023-03-18`, `sherpa-onnx-conformer-zh-stateless2-2023-05-23` |
| `fp16-tts` | 3 Kitten fp16 | Run one Kitten fp16; if it works, remove the refusal and let `TestNeedFor`-style expectations change in the unit's own test | the `Refuse` of `kind_kitten.go` | `kitten-nano-en-v0_1-fp16` (25 MB) |
| `fp16-asr` | 11 | Run one of each family (streaming zh, ZipFormer CTC zh, NeMo Parakeet, FireRed large, FunASR-nano); lift the refusal for the ones that work, keep it with the error for the ones that do not. FireRed large fp16 is 2 GB: only if the size limit was raised (the coordinator says so in the launch message) | the `Refuse` lines of `kind_streaming.go`, `kind_zipformer.go`, `kind_nemo.go`, `kind_asr_tail.go` | the smallest of each |
| `big-models` | 9 | Change `maxModelBytes` (`install.go`) to the limit the coordinator names, and anything that reads it (`need.go`); run Whisper medium.en and the Cohere model for real with memory figures; the cloud machine has 16 GB | `install.go`, `need.go` (limit only) | `sherpa-onnx-whisper-medium.en`, `sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01` |
| `runtime-v2` | 3 | Runtime v2.0.3 is pinned (Windows) but no kind uses it; it broke Kitten and Piper. Find whether it has the options for w2v-BERT and the old ZipVoice layout (`--help` of its programs, committed as `testdata/help-v2/`). If so, give those kinds `engines: v2.0.3` and run them (Linux archive for validation as in `validate_test.go`); if not, say so | `kind_zipvoice.go` (old layout only), the w2v-BERT refusal in `kind_asr_tail.go`, `pin.go` | `sherpa-onnx-w2v-bert-ctc-gl-int8-2026-11-20` |
| `voxlock` | 2 | Nobody knows what VoxLock is. Find out from the archive listing, the sherpa-onnx documentation and `--help`; wire it as an enhancement variant or a new kind, or conclude it needs something we do not have | `kind_voxlock.go`, its test | `sherpa-onnx-voxlock-int8` |

Not started unless Rob says so: `speaker-embeddings` (21 models, no standalone program; only use is choosing another
embedding model for diarization, `kind_diarization.go`) and `coverage` (one more run per distinct way of loading for
ZipFormer 3 of 37, NeMo 5 of 56, Moonshine 2 of 12, Kokoro 3 of 7).

## Results file

`documentation/archive/core-rewrite/sherpa-results/<unit>.md`:

1. A table of every model you ran for real: asset | OS | result (ok, or the error text) | run seconds | peak memory MB | what was checked.
2. How many catalog models your unit matches and offers as runnable.
3. What failed or could not be run, and why.
4. What you did not verify.

If you ran nothing for real, say that in one line.

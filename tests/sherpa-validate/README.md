# sherpa-onnx model validation

Does a model install, load and give a plausible result, on CPU? Nothing about quality or speed.

```
bash tests/sherpa-validate/run.sh <asset> [<asset>...]
```

An asset is a file name from `core/internal/platform/onnx/modelcatalog/snapshot/<release>.json`, such as
`sherpa-onnx-whisper-tiny.en.tar.bz2`. Each one is downloaded (checked against its sha256), installed by the
platform's own code, run once, checked and removed. The runtime stays in the install root
(`VALIDATE_ROOT`, default `/tmp/sherpa-validate`) for the next run. On Windows keep that path short.

The checks: speech and processed audio is not silent and 0.5 to 60 s long; a transcript of the English test
sentence has most of its words (a model of another language is given a clip from its own archive, and any
transcript counts); analysis finds at least one segment or label; punctuation changes the text.

Variables the Go test reads (`validate_test.go`): `ONNX_VALIDATE_WAV`, `ONNX_VALIDATE_TEXT`,
`ONNX_VALIDATE_OPTIONS="name=value;name=value"`, `ONNX_VALIDATE_KEEP=1`.

Nothing here calls `api.github.com`: where the API cannot be reached, the committed release lists answer.

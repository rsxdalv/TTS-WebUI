# sherpa-onnx unit `separation`: results

Runtime sherpa-onnx v1.13.8, CPU. Kind file: `core/internal/platform/onnx/kind_separation.go`.

## 1. Run for real

Both with `bash tests/sherpa-validate/run.sh <asset>` on **Linux** (cloud container). Check: install with sha256
match, run once, both output WAVs written (vocals first), not silent, 0.5 to 60 s long.

| Asset | Input | Result |
|---|---|---|
| `UVR_MDXNET_9482.onnx` | default mono 16 kHz fox clip | ok |
| `sherpa-onnx-spleeter-2stems-int8.tar.bz2` | default mono clip | **failed**: `the onnx runtime failed: exit status 255: in_sample_rate: 16000 output_sample_rate: 44100 ... offline-source-separation-spleeter-impl.h:ComputeStft:195 Invalid channel 1. Max 1` |
| `sherpa-onnx-spleeter-2stems-int8.tar.bz2` | stereo copy of the fox clip (same samples in both channels, via `ONNX_VALIDATE_WAV`) | ok |

## 2. Matched and offered

`TestSeparationMatchesTheRelease`: the kind matches **21** catalog assets (18 UVR `.onnx`, 3 Spleeter archives:
plain, fp16, int8) and **21** are runnable. No asset outside `source-separation-models` is matched; no overlap
with another kind (`TestKindsDoNotOverlap`).

## 3. Failed or could not be run

- Spleeter on a mono input fails (above). The platform does not upmix when `Mono` is false, so a mono clip sent
  to a Spleeter model errors out; it needs a stereo WAV. Not fixed, as it would need a shared-code change.
  UVR takes mono or stereo.
- Nothing was refused for size, missing file or old runtime.

## 4. Not verified

- The other 19 models, including the Spleeter fp16 and plain builds (only their file layout was read from the
  archive; `Discover` is unit-tested on fake files).
- Windows or macOS.
- A separation request through the page or the HTTP route (only the validation script and unit tests).
- Output quality; stereo input to UVR.

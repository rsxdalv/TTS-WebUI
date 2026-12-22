# Issue triage: Spotify basic-pitch

Checked 2026-12-09 against `origin/main` (058345ce), this branch (`epic/sfx`) and release v1.5.2. Nothing installed or run.

| issue | verdict | effort | one line |
|---|---|---|---|
| [#499](https://github.com/rsxdalv/TTS-WebUI/issues/499) | add | S | Not served anywhere; small Apache-2.0 audio-to-MIDI model, and Tools > Synth on `main` already opens `.mid` files |

## #499 add spotify's basic-pitch

**Coverage.** No mention of basic-pitch in the extension lists, core, engines or frontend on `main`, and none in v1.5.2. The nearest models (`rosvot`, `muscriptor`, `sheetsage2`) appear only in the audio.cpp search catalog (`core/internal/platform/audiocpp/modelsearch/catalog.json`), with no `midi` task in the platform or UI.

**Upstream.** [spotify/basic-pitch](https://github.com/spotify/basic-pitch): Apache-2.0, not archived but slow (last release v0.4.0 on 2024-08-16, last push 2025-11-13). The ONNX model is 230 KB and ships in the package. CPU is expected to be enough (not measured). It transcribes pitched notes from any audio, so there is no language limit and no lyrics.

**The TensorFlow worry in the issue.** From upstream `pyproject.toml`: below Python 3.11, Windows gets `onnxruntime` and Linux `tflite-runtime`, with no TensorFlow. At 3.11 and up it asks for `tensorflow<2.15.1`, so keep the extension on Python 3.10.

**Cheapest way to add it.** A small local Python extension on the ONNX model that returns a `.mid`, as laid out in [499-basic-pitch.md](../archive/core-rewrite/model-requests/499-basic-pitch.md) section 5. That earlier research holds up on the points rechecked here. Its note that every install row also pulls torch was not rechecked.

**Not recommended:** the browser port [`@spotify/basic-pitch`](https://github.com/spotify/basic-pitch-ts) would need no Python, but its latest npm release is 1.0.1 (2022-08-05), the repo was last pushed in 2023 and it depends on TensorFlow.js 3.

**Draft reply**

> basic-pitch is not in TTS WebUI yet. It still looks like a good fit: Apache-2.0, a 230 KB ONNX model, and no TensorFlow needed on Python 3.10. The plan is a small extension that turns audio into a MIDI file. Keeping this open until then.

// Package onnx is the onnx platform: it runs ONNX speech and audio models with
// sherpa-onnx's programs, one child process per run. No Python, uv, torch or
// venv. Windows x64 and CPU only.
//
// A model family is one file, kind_<unit>.go, that registers a [Kind]
// (registry.go); a kind's [Shape] says whether it takes text or audio and what it
// gives back.
//
// It is a platform of its own and not a uv entry because sherpa-onnx is a native
// program with onnxruntime inside its archive. It is run as a child process, not
// linked (documentation/core-rewrite/DECISIONS.md, D1 and D2).
//
// [Platform] installs the runtime and the models: the pinned ones, and others on
// demand from a live list ([Platform.InstallModel]; the list is the subpackage
// modelcatalog). [Platform.Run] runs a model once and [Handler] is the control
// API.
//
// # On disk
//
// The platform's files are all in the install folder, under platforms/onnx (the
// clips it saves are in outputs/):
//
//	platforms/onnx/runtime/              the default engine (bin/sherpa-onnx-offline-tts.exe)
//	platforms/onnx/platform.json         written last: no file, not installed
//	platforms/onnx/runtimes/<version>/   other engines, each with engine.json written last
//	platforms/onnx/models/<dir>/         one folder per model, entry.json written last
//	platforms/onnx/catalog/              cached catalog lists
//	platforms/onnx/tmp/                  the clip being generated
//	platforms/onnx/runtime-removed.json  what a removed runtime was, for restore
//
// The marker files are written last, so a half-done install reads as not
// installed and a model folder without entry.json is partial. Every install can
// be run again after a cancel or a failure.
//
// # Licences
//
// sherpa-onnx and the pinned Kitten nano model are Apache-2.0. The model folder
// carries espeak-ng-data/ (espeak-ng is GPL-3.0): it is downloaded at install and
// never redistributed. A catalog model's licence is not listed, so the app says
// to read the model card.
//
// # Not verified
//
//   - Linux, WSL and macOS have no pin and are refused (the validation test runs
//     the Linux build). GPU runtimes (CUDA, DirectML) are neither built nor run.
//   - The transcribe, process, analyze and punctuate pages in a browser.
//   - Text that is not ASCII as a command-line argument on Windows.
//   - The licence of the espeak-ng data, as stated by the model folder itself.
//   - On the /onnx page: Cancel, and Generate with a speed.
//   - In the running app: interrupting the runtime download from a page, and
//     deleting and restoring a runtime.
package onnx

# Open items and standing rules

Saved on 2026-12-03 before fifteen finished records and plans were removed from this folder. The "checked" notes mean
the code or a later document was searched that day; nothing was run.

Removed: `PLAN`, `ORCHESTRATOR`, `P0-BASELINE`, `WINDOWS-CHECKS`, `LINUX-RUNS`, `GPU-RUNS`, `DOCKER-CHECK`,
`CHECKSUM-CHECKS` (with `checksum-evidence/`), `RACE-AND-CI`, `EXT-A`, `EXT-C`, `EXT-D`, `LEAF-TABS`,
`OPENAI-API-OUT-OF-GRADIO`, `ZERO-GRADIO-STAGES-PLAN`. Each is still in git as it was at `9036666c`, for example
`git show 9036666c:documentation/core-rewrite/PLAN.md`. Six more were folded into other documents the same day:
`PLATFORM-DESIGN`, `PLATFORM-DESIGN-ONNX`, `HISTORY` and `MIGRATION` from this folder, and `CALL_TREE` and
`manual_installation` from `documentation/`. Item numbers such as P0 to P9 in older documents refer to that
`PLAN.md` and its history. The source of each line below is given in parentheses.

## Defects

- A speech stream that fails midway looks complete to the client: the engine harness ends the response normally. Fix
  in the `openai_tts_api` repository ([OPENAI-API.md](OPENAI-API.md), "When a stream fails"). A failure before any
  audio is a 502 since 2026-12-03.
- A client that gives up while the engine has not answered yet makes the listener drop the engine's registration
  (`openaiapi/routes.go`, the proxy's `ErrorHandler`; reproduced with a fake engine). From the code, not run: the
  next request then waits 90 s and answers 503, because the running engine does not register again.
- OpenAI API presets are saved to `data/api/presets/global.json` by the settings page, but nothing in Go reads them and
  `global_preset` is a 404. (OPENAI-API-OUT-OF-GRADIO, phase 4)
- Server settings are saved as a read, then a whole-section write: a change by another writer in between is lost
  (`react_ui_backend/core_settings.go`). (LEAF-TABS)
- The archive update extracts the installer zip over the install with no checksum or signature
  (`launcher/download.go`, `archive.go`). (CHECKSUM-CHECKS)
- Docker mounts only data, outputs and favorites, so recreating the container drops `.venvs`, `platforms`, `.env` and
  `config.json`. The Dockerfile says the image's uv is used; `uv` entries fetched their own. (DOCKER-CHECK)
- An `https://` URL given for a plain-http OpenAI endpoint says only "cannot reach host: EOF"
  (`platform/openai/client.go`). (LINUX-RUNS)
- Kitten TTS writes nothing to History: its upstream tab has no save step. Not checkable in this repo. (LINUX-RUNS)

## Stale text found while merging

- The root README's "Extensions" and "Red messages in console" sections describe the old shared pip environment, and it
  says ffmpeg is fetched into the folder, which is not so on macOS.
- `platform/guard_test.go`: the allow-list names the deleted `launcher/migrate.go`, and its comment and test name still
  speak of migration and `legacy-env`.
- `platform/onnx/INTEGRATION.md`, "Differences from the design", says Generate is Kitten-only; Piper (vits) runs too.

## Decisions waiting for the owner

- The launcher exe is unsigned, so SmartScreen warns. D-open-5 covers update signing only. (PLAN)
- The venv path pre-flight stops near 109 characters even when Windows long paths are on. Raise it then?
  (WINDOWS-CHECKS)
- Add a Linux pin for the `onnx` runtime? `sherpa-onnx-v1.13.8-linux-x64-shared.tar.bz2` passed install, generate,
  cancel and remove (needs GLIBC 2.16); take the digest from the release API. (LINUX-RUNS)
- The GPU panel preselects the proposed GPU and the choice cannot be changed after the platform is installed.
  Deferred, LAB-46. (GPU-RUNS)

## Work not done

- The OpenAI API presets in Go. When built: `kokoro` means `hexgrad/Kokoro-82M`; an f5-tts voice is a reference clip
  plus `params.ref_text`; send the preset's `params.voice`, not its name; chatterbox takes `audio_prompt_path` and
  `language_id`; `stream` defaults to false; `rvc_params` answers 501. (OPENAI-API-OUT-OF-GRADIO)
- The old Gradio tab code of the HF cache manager is still in the checkout with no host to show it. (LEAF-TABS, EXT-A)
- CI builds the Docker image only on push to main: no pull-request build and no start check. (DOCKER-CHECK)
- The external extension catalog repo may still list the four retired built-ins (conda optimizer, remixer, YouTube
  tutorials, ffmpeg metadata). (EXT-D)

## Never run

- Docker: not built or started since Gradio was removed, never with a GPU, and no clip from a container was seen in
  History. `--docker` on Windows and the firewall prompt for a non-loopback bind. (DOCKER-CHECK, WINDOWS-CHECKS)
- TLS: the HTTPS UI and engine views were never seen in a browser with a trusted certificate. (WINDOWS-CHECKS)
- Any platform or engine install on macOS (Go tests only) or on a Linux NVIDIA or ROCm row; the macOS and arm64
  download pins were only hash-checked. (CHECKSUM-CHECKS, LINUX-RUNS, RACE-AND-CI)
- The archive update with the app running, on Linux, or interrupted; killing only the old parent after the Windows
  swap. (WINDOWS-CHECKS)
- The engine cap with every engine busy, the idle stop of a busy engine, and audio.cpp cancel's stop-the-process
  fallback. (GPU-RUNS, WINDOWS-CHECKS)
- The Go Hugging Face cache scan and delete on a real Windows cache (junctions, copies), a shared blob store, a network
  share, a very large cache or a read-only file. (EXT-A)

## Hardware and platform limits

- Windows with long paths on still has limits: `import torch` fails (WinError 206) from a venv path of 205 characters
  (200 works), and uv's managed Python fails `import _multiprocessing` at a folder of 190. (WINDOWS-CHECKS)
- audio.cpp v0.9.6 Linux CPU builds, "portable" included, need GLIBC 2.43 and do not start on Ubuntu 24.04. Do not pin
  Linux until an older-glibc build exists. (LINUX-RUNS)
- The pinned sherpa-onnx is CPU only: `--provider=cuda` warns, runs on the CPU and exits 0. Its GPU builds need
  CUDA 12 or 13 and cuDNN 9; v1.13.8 had no DirectML or Vulkan build for Windows. (GPU-RUNS)
- audio.cpp on a GTX 1070 (Pocket TTS q8, 10.6 s clip, warm): Vulkan 1.35 s, CPU 7.2 s. (GPU-RUNS)
- `core-cross-platform.yaml` is manual on purpose and has found real macOS bugs. Run it before releases and after
  touching process, path or installer code. (RACE-AND-CI)

## Standing rules

Verification (decision D11):

- Test what the user does. Smoke scripts make the same calls as the UI, and browser scripts click the real UI served by
  the real binary. If the paths differ, that is a failure.
- A check must be able to fail: no exclusions by before/after lists or process-name filters, no "expected" note for a
  failed check, a warning is not a pass, and an unmet requirement is reported as failed.
- Compatibility checks use data the real legacy scripts wrote. Stubs stop at the boundary: fake external tools are fine,
  fake core packages are not. Unit tests with injected runners are not a smoke test.
- No placeholders on a user path: no TODO, empty checksum, endpoint the UI calls that does not exist, or silent fallback
  for unknown input.
- Anything not run is "not run", never "verified". Research cites what it read. Commit messages say what the diff does,
  and say when a fix failed.

Working in this repo:

- Never touch the developer's install state in the checkout (`installer_files/`, `.venvs/`, `platforms/`, `outputs/`,
  `favorites/`, `voices/`, `config.json`, `.env`, `data/`). Test installs go in a scratch folder without spaces.
- Agents never push to or merge into `main`, force-push, delete branches, tag, publish a release or generate a real
  signing key. The GitHub repo allows squash merges only.
- Stop only processes you started, by PID, and leave none running.
- Go file names must not end in a GOOS or GOARCH word (`_js`, `_windows`) unless a build constraint is meant.
- `extensions.json` does not survive a JSON load and dump: edit it as text.
- Do not rename a catalog entry's `package_name`: it orphans users' disabled and autostart settings and the folder.

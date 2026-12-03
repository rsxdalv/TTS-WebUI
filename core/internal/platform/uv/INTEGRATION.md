# platform/uv: the uv platform

A pinned uv, the Python it downloads, one wheel cache and one venv per own-venv entry, all inside the install
folder. The disk layout is in the package comment of `uv.go`. Only this platform provides `uv`.

## What it is

- `Install` fetches the pinned uv (`pin.go`; checksums from the release's `.sha256` files), Python 3.10.11 (by
  uv, into `platforms/uv/python`) and the tools, makes the cache folder and writes `platform.json` last. It needs
  the GPU choice. It warns, and goes on, when the cache and `.venvs` cannot share a file by hardlink (every venv
  then keeps its own torch). After a cancel or failure it can be run again. `Repair` is `Install`; `Uninstall`
  removes `platforms/uv` and keeps the cache.
- `Create`, `Remove`, `EntryStatus` handle `.venvs/<package>`: `installing.json` while unfinished, `entry.json`
  written last.
- `Command` resolves `uv`, or an entry's venv Python run directly. No shell, and there is no main Python.

Outside the package: the torch rows (`cu128`, `cu126`, `cpu`, `rocm7.2`, `xpu`, `pypi`), the default row per GPU
choice and OS, and GPU detection are in `internal/torchrows`. `extcatalog` installs platforms before entries,
answers `409 {"needs":"gpu_choice"}` until an install that needs this platform carries `gpu`, serves
`GET /api/extcatalog/uv-platform`, and reads an entry's `python` and `torch` fields. The launcher removes the
platform (`POST /api/ext/storage/uv/uninstall`, refused while the app runs or any venv exists) and clears the
wheel cache (`POST /api/ext/storage/cache/clear`); both are refused during an install.

## Command environment

- `UV_NO_CONFIG=1` keeps uv away from `pyproject.toml` and user configuration. The cache and Python folders are
  set to ours, `UV_PYTHON_DOWNLOADS=manual`, and `UV_LINK_MODE=hardlink` except on macOS (APFS clones by default).
- `TEMP`, `TMP`, `TMPDIR` are the install's `temp/`, so wheel downloads and builds do not fill the system temp
  folder.
- One value per variable (names without case on Windows) and one `PATH`, tools first. A child that saw both
  `Path` and `PATH` took the one without the tools and could not start ffmpeg.
- A venv's Python is chosen with `--python <version> --managed-python --no-python-downloads`.
  `UV_PYTHON_PREFERENCE` is not set: it conflicts with `--managed-python`.

## Entries

`Create` makes the venv, then installs the row's torch, torchcodec, xformers (the `cu128` row only; its wheel is
built for cu128), and the requirements together with `compatibility` (`entry.go`: gradio for the engines' pages,
scipy for the engine harness, pip because engines run `python -m pip`, and a few more).

- The package name must match `^[A-Za-z0-9][A-Za-z0-9._-]*$` (it becomes a folder name); `python` must be a 3.x
  version number.
- A venv whose last install did not finish is deleted and made again: uv will not install over a half-linked
  package. The downloads stay in the cache.
- A venv with a Python but neither `entry.json` nor `installing.json` (older installs) counts as installed.
- Pre-flight, before the venv is made: on Windows the venv path plus 150 must not pass 259 (the deepest file of
  a real torch venv was 138 below the venv folder). Free disk must cover 1000 MB, plus twice the torch row's size
  while no installed venv uses that row. Free space that cannot be read does not block.
- There is no dependency check for an own-venv entry.
- `Remove` frees little disk: the venv's files are hardlinks into `cache/`, which keeps them for the next engine.
  It reports the venv's size, the disk actually freed and the cache size. The caller stops a running engine first
  (Windows cannot delete a running `python.exe`).

## Tools (git, ffmpeg)

Pins are in `toolspin.go`; changing one is a reviewed change. A platform and architecture without a pin uses the
system's program (for git on macOS, dugite-native's builds were not looked at).

| Tool | Windows | Linux | macOS |
|---|---|---|---|
| git | MinGit 2.56.1 (amd64, arm64) | dugite-native 2.56.1 (amd64, arm64), only if the machine has no git | system (`xcode-select --install`) |
| ffmpeg | BtbN `gpl-shared` 8.1.3 (amd64) | the same build (amd64, arm64) | system (`brew install ffmpeg`); BtbN has no macOS builds |

- ffmpeg must be the **shared** build: every venv has `torchcodec`, which loads ffmpeg's libraries
  (`LD_LIBRARY_PATH` on Linux). A static program passes `ffmpeg -version` and torchcodec still fails. The pin is a
  BtbN **monthly** autobuild, because daily ones are removed.
- They live in `platforms/uv/tools/<name>/`, unpacked into `<name>.new`, then swapped in with `tool.json`.
  `Install` fetches them and `Create` fetches what is missing, so an older platform gets them on its next engine
  install. Their folders are first on `PATH` for every command: uv needs git for `git+` requirements, engines
  need ffmpeg.
- A download goes to `.part` and is renamed only after its SHA-256 matches. The assets are not signed, and a
  checksum file beside an asset would not catch a replaced release: the pin in the source is the defence.
- Unpacking refuses `..` and anything that would land outside the folder. Zips may hold no links; tar archives
  keep symlinks that stay inside. Go has no xz, so `.tar.xz` is unpacked by the platform's Python (`tarfile`).

### Linux git

Despite its README, dugite-native (the GitHub Desktop team's git; GPL-2.0, with MIT git-lfs and Git Credential
Manager) links the host's libraries: glibc 2.34 or newer, and `libcurl.so.4` for https. So it is a fallback and
never replaces a working system git. Before the swap, `git --version` and `git-remote-https` are run; if they
cannot load, the install fails and says to use the package manager. It needs `GIT_EXEC_PATH` and
`GIT_TEMPLATE_DIR`, set for every command, because its compiled prefix is `/`.

It was chosen because git-scm.com ships source only, distribution packages are not portable, and conda-forge's git
needs conda's solver and more packages.

Where git is neither present nor pinned, an entry with a `git+` requirement is refused with
`409 {"needs":"git"}` and per-OS instructions, before anything is downloaded and before the GPU question
(`CheckGit`). A git that is not executable does not count, and empty `PATH` entries are not searched.

## Install steps and parallel fetches

uv draws progress bars only on a terminal, so a long step (torch is gigabytes) would print nothing.

- `platform.Reporter` (in the context) takes the plan and per-step changes. The install stream is NDJSON:
  `{"plan":[...]}` and `{"step":{...}}` beside `{"line"}` and the final `{"done","ok"}`, so a client reading only
  lines is unaffected. Ids here: `uv`, `python`, `git`, `ffmpeg`, and `<package>:venv`, `:torch`, `:wheels`,
  `:requirements`.
- The platform's own downloads report bytes. For torch the cache's growth (folders with a top-level `torch/`) is
  measured against a guess of 4/3 of the row's size and marked estimated; it moves in jumps. The requirements
  step counts uv's `Downloading` / `Downloaded` lines.
- `Install` fetches Python and the tools at the same time; the first error cancels the rest. `emit` is locked,
  because callers keep a log slice.
- `Create` prefetches the requirements' wheels while torch downloads (`uv pip compile`, the torch family cut from
  the pins because it must come from the row's index, then `uv pip install --no-deps --target` a scratch folder).
  A failure is only a log line; requirements with options other than `-r` are not prefetched.
  `TTS_PREFETCH_WHEELS=0` turns it off. With a stand-in uv it is off unless `Options.Prefetch`.

## Known limits and not run

- The GPU choice is fixed when the platform is installed (changing it means removing every venv and the
  platform), and the page preselects the proposed GPU. LAB-46, deferred on 2026-11-24: a detected GPU should be a
  suggestion, and a changeable choice needs a second torch row per entry with the extra download shown.
- The path pre-flight ignores Windows long-path support.
- The prefetch gains nothing on the CPU row (the downloads share the link); a gain on a large torch is not shown.
- The Linux git pin was written up as a proposal for confirmation; no confirmation is recorded.
- Not run: macOS and arm64 (pins hash-checked only); a Linux NVIDIA or ROCm row; the Linux git pin on a host
  without libcurl or with an older glibc (fake archives only) or from the launcher page; the free-disk refusal on
  a really full disk; long paths off; `--system-python` together with this platform.

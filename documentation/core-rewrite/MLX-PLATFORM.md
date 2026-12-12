# MLX (Apple silicon) in the core

Written 2026-12-11 for the ACE Music V1 Flash work. Not run on a Mac: tests are Go unit tests with the OS/CPU injected.

## What existed

- `gpu.Apple` ("Apple M Series Chip") is a **torch** choice: `torchrows.Default(Apple, "darwin")` is the `pypi` row (stock macOS torch, which has the `mps` backend). `torchrows.Detect` proposes it on darwin/arm64. Nothing in the Go core or `tts_webui/` knew MLX.
- `requires` (`platform/requires`) names platforms (`uv`, `onnx`, `audiocpp`, `system`, `main-python`). `extcatalog.RequiresGraph` fills `Provided` from what is ready and `Installable` from what an install can set up. A name that is reserved but neither provided nor installable is a refusal with its reason (HTTP 400 "<entry> requires <name> (<why>)").

## Where MLX belongs

MLX is not PyTorch and not an installable platform: it is a **hardware/OS fact** (macOS on arm64) that lets an engine's own venv install the `mlx`, `mlx-lm` wheels (they have no Intel-Mac, Linux-CPU-useful or Windows build for the engines we care about). So it is an *accelerator requirement*, the same shape as a platform name in `requires`, but never `Installable`. The `mps` torch choice stays as it is; an engine can use torch-mps, MLX, or both.

## Changed

- `gpu.MLXAvailable(goos, goarch)` (darwin && arm64) and `gpu.MLXName`; `Label.MLX()` (true for Apple only).
- `requires.MLX = "mlx"`, a reserved name (no catalog entry may take it) with the reason "mlx needs a Mac with Apple silicon".
- `extcatalog.Options.MLX func() bool` (nil = the process's OS/arch); `RequiresGraph` adds `Provided["mlx"]` when true. So `"requires": ["uv", "mlx"]` on an entry installs on an Apple-silicon Mac and is refused anywhere else with the reason, instead of building a venv that cannot run.
- The GPU proposal reason (`proposeGPU`) says "(MLX available)" on Apple silicon; preflight gets an informational `MLX` pass line there (no line elsewhere).
- Tests: `gpu`, `preflight`, `extcatalog/requires_test.go` (provided/missing/blocked, reserved name).

## Left

- No catalog entry uses `mlx` yet (the ACE Music extension should: `"requires": ["uv", "mlx"]` for an MLX-only entry, or no requirement plus an `acemusic[mlx]` extra, whose own markers keep it Apple-only).
- Per-platform extras (install `pkg[mlx]` only on mlx, `pkg[pytorch,vllm]` on CUDA) are not an entry field: today the extra is picked in the entry's requirements string/pyproject markers. If wanted: an entry field `requirements_by` keyed by accelerator, read in `serverpy/extcatalog` entry building.
- The frontend does not show "mlx" in the hardware/GPU info page; `/requires` state already lists it by name.
- Nothing was run on a Mac; Intel Macs are `darwin/amd64` and get no MLX.

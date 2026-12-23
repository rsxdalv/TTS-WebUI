# Generation survey: system A (decorators) against system B (host effects)

Runs each engine's generate handler through both systems and compares what was written and what went back to the UI.
The results and the cutover plan are in
[`documentation/core-rewrite/GENERATION-CUTOVER-SURVEY.md`](../../documentation/core-rewrite/GENERATION-CUTOVER-SURVEY.md).

## Run it

```bash
./clone.sh
```

```bash
./setup_env.sh
```

```bash
../../../venvs/harness/bin/python run.py --all
```

```bash
python3 static_scan.py
```

`clone.sh` puts the engine repos in `../../../engines` (outside this repository); `SURVEY_ENGINES_DIR` overrides it.
The repos are cloned at their current heads, so a later run may see newer engine code than the recorded results
(each result holds the commit it ran). `A` is taken from the commit `6b25d5a0`, so this checkout must not be shallow.

## What one run does

For each engine, in separate processes with fresh working directories:

| Variant | Engine code | Host `tts_webui` |
|---|---|---|
| `A` | as published | `main` before PR 815 (`6b25d5a0`, `--host-a` to change) |
| `B_legacy` | as published | this checkout |
| `B_plain` | system A decorator lines removed automatically | this checkout |
| `B_patch` | `engine-patches/<name>-*-generation-effects.patch` applied | this checkout |
| `B_fixed` | patched (or plain) | this checkout + `documentation/core-rewrite/pr815-proposed-fixes.patch` |

The child (`child.py`) imports the engine module, builds its tab inside real `gradio.Blocks`, finds the handler behind
the button, calls it with the components' defaults overridden by the spec, and records every file under the working
directory (WAV by hash, JSON without `date` but with its key order, `.npz` array by array) and every value returned to
the UI. Dates are replaced by `<date>`. `matches_A` is strict.

**Stubs prove the wiring, not the model.** By default, libraries the engine imports and the machine does not have are
replaced by inert stand-ins (`stubs.py`), and `fakes(ctx)` in the spec replaces the model with deterministic audio
(seeded noise, so a missing seed shows). `tts_webui` and the engine itself are never stubbed.

## With the real model

Install the engine's dependencies into its own environment (plus the host's: `numpy scipy gradio==5.49.1 deprecated
mutagen fastapi uvicorn ffmpeg-python`), then:

```bash
python run.py kokoro --real --python /path/to/venv/bin/python --variants A B_patch B_fixed
```

`A` is run twice; `a_is_deterministic: false` means the model does not repeat itself and byte comparison says nothing.

## Files

- `engines/<name>.py`: how to call one engine (see the docstring of `run.py` and `engines/kokoro.py`)
- `results/<name>.json`, `results/<name>.real.json`: recorded outcomes
- `notes/<name>.md`: code review per repo
- `static.json`: output of `static_scan.py`
- `repos.txt`, `clone-status.txt`: what was asked for and what could be cloned
- `SURVEY_SLOTS` (default 3): engine processes allowed at once on the machine

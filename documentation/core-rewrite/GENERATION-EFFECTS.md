# Generation effects: from nine decorators to none

Written 2026-12-09. Code: `tts_webui/generation/`, tests: `tests/test_generation.py`.

## The problem

Every Python engine stacked the same nine decorators on its generate function (outer extension hook, seed, metadata,
wav, model type, base filename, date, log, inner extension hook, timer). Twenty-five engine repos carry the same
eleven lines, and the order matters (the metadata decorator must sit outside the wav one, `_type` must be injected before
the filename one, ...). Go grew a second implementation of the layout (`core/internal/platform/openai/save.go`) for
everything that is not a Python engine.

## What the nine are

All of them are a function of three things: the **parameters** the call got, the **result** the engine made, and the
**name** of the model. Only the seed has to run in the engine's process (it seeds torch/numpy around the call).

## Experiments (Kokoro, CPU, real weights, `seed=1`, "Hello there.")

The baseline is the unchanged 9-decorator `tts_decorated`. "Identical" means the WAV bytes equal, the JSON equal apart
from `date`, and the same key order.

| | Direction | Engine code | Result |
|---|---|---|---|
| A | **Fused**: `@generation("kokoro")` replaces the stack | 11 lines -> 1 | identical |
| B | **Invisible**: `dictionarize` (the one boundary 21 of 23 engines already call) applies the effects; the engine passes its plain function | 11 lines -> 0 | identical, also over the shim's HTTP API and real Gradio 6 |
| C | **Go saves**: engine returns audio and parameters, Go writes the folder with the existing `openai.SaveClipFields` | 0 | Go reproduces the Python JSON field for field, the same hash (`sha256` of the sample bytes equals `sha256(array.tobytes())`) and byte-equal WAV; it adds the waveform PNG. Not wired, see "Next" |
| D | **Models at the host**: `GET /models`, `POST /models/unload` on every engine process, plus `TTS_WEBUI_MODEL_IDLE_SECONDS` | no unload button, no per-engine Go route | works on the shim and on real Gradio; regenerating after an unload reloads |

B is the one to use. A stays for code that calls its generate function without the UI (a script, a test, another
engine) and wants the same folder. C is where the saving should end up.

## How B decides things without decorators

- **Model name**: the engine package (`tts_webui_extension.kokoro` -> `kokoro`), which Go already sets
  (`TTS_WEBUI_EXTENSION_PACKAGE`). `with_effects(fn, "other")` overrides it.
- **Only audio results**: a result without `audio_out` passes through, so `dictionarize` of a tokenizer or a refresh
  button is untouched.
- **Already finished**: a result that already has `folder_root` and `metadata` (a legacy stack) passes through, so an engine
  that still carries the decorators is saved once, not twice. This is what makes the migration one engine at a time.
- **Seed**: applied when the call has a `seed` parameter. The old stack also set the "no seed" cuDNN flags for engines
  without one; nothing relies on that.
- **`_type`**: passed to the function only if it names that parameter (only ace_step does).

## What an engine says it needs, as data in its result (no wrappers)

| Key | Replaces |
|---|---|
| `title` | `decorator_rvc_use_model_name_as_text` (the folder name uses the model, not the text) |
| `metadata_extra` | the private metadata decorators of musicgen and bark |
| `artifacts` `{".npz": fn(path, metadata)}` | `decorator_save_musicgen_npz`, bark's npz |
| `long` | `_long` in the folder name (as before) |

Bark's own metadata format and musicgen's are not migrated here: they need their repos.

## Migrating an engine (Kokoro as the example)

```python
# before
from tts_webui.decorators import *
from tts_webui.extensions_loader.decorator_extensions import decorator_extension_inner, decorator_extension_outer

@functools.wraps(tts)
@decorator_extension_outer
@decorator_apply_torch_seed
@decorator_save_metadata
@decorator_save_wav
@decorator_add_model_type("kokoro")
@decorator_add_base_filename
@decorator_add_date
@decorator_log_generation
@decorator_extension_inner
@log_function_time
def tts_decorated(*args, **kwargs):
    return tts(*args, **kwargs)
...
**dictionarize(fn=tts_decorated, ...)

# after
**dictionarize(fn=tts, ...)      # nothing else
```

## Decorator extensions are retired

Research (subagent, 2026-12-09): the catalog had exactly one decorator extension, the built-in Save Ogg/Flac, whose
install URL does not resolve; no third-party decorator extension was found on GitHub, PyPI, Reddit or the wiki
(0 confirmed; private ones cannot be seen). The only user-facing issue found (rsxdalv/TTS-WebUI#617, per the research, not re-checked) asked how to turn it off.

Done here: `decorator_extension_{outer,inner}[_generator]` are pass-throughs (the published engines keep importing
them, and nothing is loaded or asked of the core at start-up any more); the catalog entry and
`extensions/builtin/extension_decorator_save_ffmpeg` are removed; a list handed over by an older core is reported once
("retired and ignored").

**What users lose:** the `.ogg`/`.flac` copies (with the metadata in the comment tag) that Save Ogg wrote next to every
generation, for those who had `ffmpeg-python`. Go's `audioenc` can write the same files (flac and Opus-in-Ogg in pure Go)
when saving moves to Go (C).

## Next

1. **C, wire it.** Python engines return `{audio_out, metadata}` and Go saves (`TTS_WEBUI_SAVE=host` for the engine
   process makes `finish(save=False)` skip file writing). One layout implementation, atomic folders (no half-written
   folder in History), `_2` suffix instead of the same-second overwrite the Python side has, and ogg/flac copies from
   `audioenc`.
2. Drop the two extension lines and the nine decorators from the engine repos, one engine at a time (B makes each step
   safe); then delete `tts_webui/decorators/*` except `dictionarize`.
3. Go: delete the decorator half of `extcatalog.Resolve`, `TTS_WEBUI_DECORATORS`, `disabled_decorators`, the
   `kind=decorator` list and its UI (about 110 Go and 45 frontend references, mostly tests).
4. Replace the per-engine `*_unload_model` Gradio endpoints and the `engineOwners` entries with the generic `/models`.

## Findings on the side

- **Kokoro's unload does not free the weights.** Its `get_model` keeps a module-level `_models` dict next to
  `manage_model_state`, so `unload` clears the registry but the model stays referenced (RSS 1265 MB before and after;
  1135 MB once the dict is cleared). The engine should drop its own cache.
- The old stack overwrites a folder when two generations start in the same second (same name); Go's saver numbers it.
- The accumulated generator variants hashed only the last chunk; the new accumulated mode hashes the saved audio.
- Kokoro on a fresh machine needs the spaCy model `en_core_web_sm` installed (misaki tries `uv pip install` and exits
  with code 2 without saying why when there is no uv environment).

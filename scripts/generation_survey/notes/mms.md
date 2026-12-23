# mms

Engine commit `2ff2f73` (0.2.0). Paths below are in `tts_webui_extension/mms/`.

## Wiring

- One decorated function, `generate_audio_with_mms` (`main.py:30-40`): `decorator_extension_outer`,
  `apply_torch_seed`, `save_metadata`, `save_wav`, `add_model_type("mms")`, `add_base_filename`, `add_date`,
  `log_generation`, `decorator_extension_inner`, `log_function_time`. No private decorators. It only forwards to
  `api.tts`.
- UI: one button, `dictionarize` (`main.py:142-149`), `api_name="mms"`. Not a generator. The Bundled page
  (`ui/page.json`), the React page and the chain node `tts.mms` all reach it through `/api/gradio/mms`.
- Other handlers: `randomize_seed` (direct `.click`) and `unload_model_button("mms")`. Neither returns audio, so
  nothing new starts being saved under B.
- `openai_api_adapter.py`: calls `api.tts` directly (subprocess harness when `OPENAI_PROXY_HOST` is set, else the
  in-process registry). It never saved a generation under A and does not under B.
- Model name "mms" equals the package name, so no override is needed.
- Other callers of `generate_audio_with_mms`: none in the engine, the host, or the engine clones in
  `/home/user/engines`.

## Stubbed result

`results/mms.json`. Calls: the UI handler twice (defaults; language `deu` with non-default sliders) and the
adapter's `tts_fn` with and without a `language` param. Fakes replace `VitsModel`/`VitsTokenizer` and iso639's `Lang`.

| Variant | import | callable | matches A |
|---|---|---|---|
| A | yes | yes | - |
| B_legacy | yes | yes | yes, strictly |
| B_plain | yes | yes | only the `"outputs"` key position differs |
| B_patch | yes | yes | only the `"outputs"` key position differs |
| B_fixed | yes | yes | yes, strictly |

"Callable" for the `language` adapter call means the harness recorded the same `TypeError` in every variant (below).

## Real result

`results/mms.real.json`. Fresh uv venv, Python 3.13, torch 2.16.0+cpu, transformers 5.24.1, openai_tts_api 1.5.2,
gradio 5.49.1; weights `facebook/mms-tts-eng` and `-deu`, CPU. The venv and weights were deleted afterwards.

- Install: the engine installs from its `pyproject.toml`. Import: ok once `gradio_iconbutton` (a host dependency,
  not the engine's) was added.
- A repeats itself (two runs equal). B_patch: same WAV bytes and metadata values, only the `"outputs"` key position
  differs. B_fixed: matches A strictly.
- OpenAI path: the harness app (`create_app`, through FastAPI's TestClient) returns a WAV in A and B; with
  `params={"language": "deu"}` it returns HTTP 500 in both.
- Not run: the engine started by the Go core, a real browser, the in-process registry, the unload button, GPU.

## Broken under A

- The OpenAI API cannot choose a language: `openai_api_adapter.py:12-16` passes `language=` and also `**params`, so
  `params={"language": ...}` raises `TypeError: ... multiple values for keyword argument 'language'` (run, HTTP 500).
  By reading the code, `noise_scale` and `noise_scale_duration` fail the same way. Every API request is therefore
  English with default noise.
- `main.py:57,63` cut language codes to 3 letters. 66 list entries carry a script or dialect suffix; for
  `azj-script_latin` the UI sends `azj`, and `facebook/mms-tts-azj` is not available (HTTP 401) while the full name
  is (200). The other 65 were not checked one by one.
- Minor: `main.py:162` returns the old requirement URL (`extension_mms`); `test_api.py:1` (`from api import tts`)
  only imports from inside the package folder.

## Breaks only under B

- Unpatched engine: nothing. With the patch on an unfixed PR 815, only the metadata key order (fixed by
  `pr815-proposed-fixes.patch`).
- Patched engine on a host WITHOUT system B (main before PR 815): every UI generation fails with
  `KeyError: 'metadata'` in `unmap_outputs` and nothing is saved (run with fakes; the adapter path still works).

## Patch

`documentation/core-rewrite/engine-patches/mms-0001-generation-effects.patch`: removes the ten decorators, their
imports and the wrapper `generate_audio_with_mms`, and passes `api.tts` to `dictionarize` (+1 / -34, `main.py`
only). Needs system B in the host; strict parity also needs `pr815-proposed-fixes.patch`. No version bump.
The engine's own `tests/test_openai_api_adapter.py` passes (2 tests).

## Cutover notes

- Effort and risk: very low. One function, not a generator, no extra artifacts.
- Owner decision (applies to all engines): installs come from `@main`, so pushing this patch before released hosts
  have system B breaks MMS generation on older hosts (see above). Push after the host release, or keep a fallback.
- Separate from the cutover: fix the two bugs above (drop the named keys from `params` before `**params`; keep the
  full language code).

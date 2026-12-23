# openai_tts_api

Static review of clone `8fb044c` of the extension, the `openai_api_adapter.py` files in `/home/user/engines/*/` (and `vibevoice/realtime`), and this branch of TTS-WebUI. Nothing was run against a model. Paths below are relative to `/home/user/engines/`; `OAI/` = `openai_tts_api/tts_webui_extension/openai_tts_api/`.

**Short answer.** The extension uses no system A decorator and reads no `folder_root` / `metadata` key. An API request saves nothing under A, with one exception: **F5-TTS**, whose two adapters call the decorated `infer_decorated`. Host B alone changes nothing on the API path. Engines dropping decorators changes F5 only.

## Wiring

- No decorator, `dictionarize`, or `tts_webui.decorators` import anywhere in the extension. Its UI uses direct `.click` (`OAI/api_caller_ui.py:128`, `OAI/extra_functions_ui.py:30-34`). Its only `tts_webui` imports are config, `core_bridge` (`OAI/api/audio.py:43`) and `torch_load_patch`.
- Path 1, the current one: Go listener -> engine process -> `harness`. The harness calls `tts_fn` (`OAI/harness/app.py:180`) and turns a dict or `(sr, array)` tuple into WAV (`app.py:181-187`, `harness/helpers.py:15-43`). Only `audio_out` is read. `wav_stream` likewise (`helpers.py:72-84`). The engine starts it only with `OPENAI_PROXY_HOST` set (`core/internal/serverpy/extprocs/extprocs.go:468`). There is no file writing in the harness or in `core/internal/openaiapi`.
- Path 2, the legacy Python server (`OAI/router.py`; started by the extension's UI button or `auto_start`, `OAI/main.py:21-36`, `:322-336`, or standalone): in-process adapters in `OAI/services/adapters.py`, plus adapters engines register when `OPENAI_PROXY_HOST` is unset. `generate_speech` reads only `result["audio_out"]` (`OAI/services/tts_service.py:146-147`). `documentation/core-rewrite/OPENAI-API.md` says the core no longer runs this server.
- `rvc_params` (request or preset) goes to the **plain** `run_rvc` (`tts_service.py:122,137`), not `run_rvc_decorated` (`rvc/tts_webui_extension/rvc/rvc_tab.py:115`). Nothing is saved.
- "Test Voice" button: calls `_preset_adapter` in process (`OAI/extra_functions_ui.py:26`), so it saves only if the preset resolves to F5.
- Proxy adapters (`OAI/services/proxy_registry.py:71-100`) forward HTTP and save nothing themselves.
- `OAI/threader.py` is not imported by anything (its app path at `:37` is stale).

**Files written by an API request under A (F5 only):** `outputs/<YYYY-MM-DD_HH-MM-SS>__f5_tts__<title>/<same>.wav` and `.json` (stack at `f5_tts/tts_webui_extension/f5_tts/gradio_app.py:142-151`; layout from `tts_webui/decorators/decorator_add_base_filename.py:24-39`, `decorator_save_wav.py`, `decorator_save_metadata.py`). `show_info=print` is stored as a non-serializable placeholder. `infer` also leaves a spectrogram PNG in the temp directory (`gradio_app.py`, end of `infer`, `delete=False`), with or without decorators. An input with `[pause:...]` tags is one generation per stretch, so one folder per stretch.

(1) Host gets B: same files. `with_effects` is applied only inside `dictionarize` and does not rebind the engine's function, and a finished result passes through (`tts_webui/generation/effects.py:62-63,110`).
(2) Engines drop decorators: F5 API requests stop saving (see "Breaks only under B"). All others unchanged.

## API callers per engine

"Stack" = the engine's UI function carries the system A decorators today. "Saved today" is about API requests.

### Engine-owned adapters

| Engine | Adapter calls | Target | Stack | Saved today | After decorators are dropped and the plain fn goes to `dictionarize` |
|---|---|---|---|---|---|
| chatterbox | `api.tts`, `api.tts_stream` (`openai_api_adapter.py:55-72`) | plain | yes (`gradio_app.py:33-59`) | no | no change |
| dramabox | `api.tts` (`:26-40`) | plain, tuple | no | no | no change |
| **f5_tts** | `gradio_app.infer_decorated` (`:66,77`) | **decorated** | yes (`gradio_app.py:142-151`) | **yes** | **saving stops; ImportError if the name is removed** |
| fireredtts2 | `api.tts` (`:4-20`) | plain, tuple | no (`api.py:68` `tts_decorated` is a bare pass-through) | no | no change |
| higgs_v2 | `api.tts` (`:91-99`) | plain | yes (`gradio_app.py:20-30`) | no | no change |
| kitten_tts | `api.tts` (`:4-17`) | plain, tuple | no | no | no change |
| kokoro | `main.tts` (`:17-31`) | plain | yes (`main.py:262-272`, on `tts_decorated`) | no | no change |
| kyutai_tts | `main.tts` (`:18-28`) | plain | yes (`main.py:120-130`) | no | no change |
| maha_tts | `api.tts` (`:14-28`) | plain | yes (`main.py:15-25`) | no | no change |
| megatts3 | `tts.tts` (`:4-19`) | plain | no (`tts.py:64` is a bare pass-through) | no | no change |
| mms | `api.tts` (`:4-19`) | plain | yes (`main.py:30-40`) | no | no change |
| omnivoice | `api.generate` (`:3,17-55`) | plain | no | no | no change |
| parler_tts | `api.tts` (`:4-18`) | plain | yes (`main.py:60-70`) | no | no change |
| piper_tts | `api.tts` (`:20-36`) | plain | yes (`gradio_app.py:55-65`) | no | no change |
| qwen3_tts | `api.tts` (`:26-37`) | plain, tuple | no | no | no change |
| styletts2 | `main.tts` (`:25-32`) | plain | yes (`main.py:159-169`) | no | no change |
| vall_e_x | `api.tts` (`:34-37`) | plain | yes (`main.py:22-32`) | no | no change |
| vibevoice | own inference on `backend_api.get_instance` (`:33-78`) | no engine generate fn | no | no | no change |
| vibevoice_realtime | `main.tts` (`:18-27`) | plain | yes (`main.py:96-106`) | no | no change |

### Legacy in-process adapters (`OAI/services/adapters.py`)

| Model | Calls | Saved today | After cutover |
|---|---|---|---|
| kokoro | `kokoro.main.tts` (`:13-23`) | no | no change |
| chatterbox (+ stream) | `chatterbox.api.tts` / `tts_stream` (`:26-40`, `:108-145`) | no | no change |
| styletts2 | `styletts2.main.tts` (`:43-49`) | no | no change |
| **f5-tts** | `f5_tts.gradio_app.infer_decorated` (`:52-89`) | **yes** | **same break as the engine adapter** |
| vall-e-x | `vall_e_x.api.tts` (`:92-105`) | no | no change |

### Other Python callers in TTS-WebUI

None call an engine's generate function. The only engine imports in `tts_webui/`, `extensions/` and `core/` are `importlib.import_module(f"{package}.main")` in `tts_webui/extensions_loader/proxy_harness.py:14` and `tts_webui/zero_gradio/shim_harness.py:89`, which call the extension entry point. Go reaches engines by Gradio API name or HTTP (`core/react_ui_backend/gradio/gradio_engines.go`), not Python.

## Broken under A

Found by reading; only the duplicate-keyword error was reproduced, with a stand-in function.

1. **mms**: `params.language`, `noise_scale`, `noise_scale_duration` or `speaking_rate` in a request raises "got multiple values for keyword argument" (`mms/.../openai_api_adapter.py:10-17`: named arguments plus `**params`).
2. **omnivoice**: the same for `params` with `speed`, `mode`, `ref_audio` or `text` (`:24-30`, `:42-48`).
3. **maha_tts**: `GET /v1/audio/voices/maha_tts` fails. `_get_maha_tts_voices()` takes no argument (`openai_api_adapter.py:4,55`) and the harness passes the model (`OAI/harness/app.py:201`).
4. **Tuple engines on the legacy server** (dramabox `api.py:89`, fireredtts2 `api.py:64`, kitten_tts `api.py:15`, qwen3_tts `api.py:62`): `webui_to_wav` does `result["audio_out"]` on a tuple -> TypeError (`tts_service.py:147`). The harness path accepts tuples.
5. **Legacy vall-e-x adapter**: `params` with `prompt`, `language`, `accent` or `mode` passes them twice (`adapters.py:95-102`).
6. **Shipped preset `f5_tts_default`** has `voice: "default"` (`OAI/utils/presets.py:63-68`), which the legacy F5 adapter rejects with ValueError. The Go listener has no presets at all, so `global_preset` is not served there.
7. Not verified: megatts3 returns `model.forward(...)` (`tts.py:55`); its type was not checked against the upstream package.

## Breaks only under B

- **F5-TTS, both adapters.** If the engine removes the decorator lines but keeps the name `infer_decorated`, API requests silently stop producing `outputs/` folders (the UI still saves through `dictionarize`). If it renames or removes the function, both imports fail at request time: `f5_tts/.../openai_api_adapter.py:66` and `OAI/services/adapters.py:55`. `infer` is not a drop-in replacement: it returns a tuple, not the `{"audio_out": ...}` dict.
- Nothing else. No adapter depends on `folder_root` / `metadata`, and the extension imports nothing from `tts_webui.decorators`, so deleting the host decorators later does not affect it.

## Cutover notes

- Decide (owner): should API generations be saved? Today only F5 does, which looks incidental to which function its adapter picked.
- To keep F5 saving: in both adapters wrap the plain function, e.g. `tts_webui.generation.with_effects(fn, "f5_tts")(...)`, or put `@generation("f5_tts")` on the engine function (the UI then passes the finished result through). Differences from A: `with_effects` seeds only when `seed` is among the arguments, and both need a host that has B, while older hosts do not have `tts_webui.generation`.
- To stop saving: just call the plain dict-returning function; no other adapter needs a change.
- Order: change `OAI/services/adapters.py:55` and the F5 adapter in the same step as the F5 engine, or keep the `infer_decorated` name as the dict-returning function.
- Do not put `@generation` on other engines' plain `tts` casually: their API requests would start saving.
- If saving for the whole API is wanted, the one common point for current requests is the harness (`app.py:180`, streaming `:151-176`); the legacy server's is `tts_service.generate_speech`.

Update: `ecc55def` (#878, merged into this branch after the review) serves `global_preset` presets on the Go listener again,
so the remark that it has none no longer holds.

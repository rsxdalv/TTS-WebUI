# Prompt: Musicgen and MAGNeT fail on xformers (try skipping xformers)

Paste everything below the line into a new session in this folder (epic/flat-ui).

---

Musicgen and MAGNeT are installed in this app (own venvs `.venvs/tts_webui_extension.musicgen` and `.magnet`, repos
rsxdalv/tts_webui_extension.musicgen and .magnet, both at 0.1.1 on main) but generating fails. Your job: make them generate
without xformers, then show the real error in the page when a generation fails. Board card LAB-139 is the earlier work.

**What is known (already diagnosed, do not redo)**
- The engines start and show "ready". Generate returns a bare `500 Internal Server Error` from `POST /api/gradio/musicgen`
  (and `/api/gradio/magnet`). The page shows nothing, so the user cannot see why.
- The real error, found by running the extension's tab in the venv with `show_error=True`:
  `ImportError: xformers is not installed` raised by `audiocraft/modules/transformer.py::_verify_xformers_memory_efficient_compat`
  (it does `from xformers.ops import memory_efficient_attention, LowerTriangularMask` and turns any ImportError into that message),
  called from `StreamingMultiheadAttention.__init__` while `MusicGen.get_pretrained` builds the LM.
- xformers 0.0.36 IS installed in the venv (torch 2.11.0+cu126), but `xformers.ops` needs `mslk`, and the `mslk` in the venv is an
  empty placeholder (dist-info 0.0.0, no module). The warning says to install mslk from the PyTorch index for the torch build;
  that index has nothing usable here. Same library in MAGNeT, so it fails the same way. The old audiocraft package had it too.
- `facebook/musicgen-small` is already downloaded (HF cache, finished). Do not trigger any other download.

**What to try (option 2, the user chose this one)**
Make audiocraft use PyTorch's own attention (`F.scaled_dot_product_attention`) instead of xformers, from the extension code, not
by editing site-packages (that is the third-party `tts-webui.audiocraft` dependency). Likely shape: in `musicgen_tab.py` and
`magnet_tab.py` (copies in the two repos' `tts_webui_extension/<name>/`), before the first model is built, patch
`audiocraft.modules.transformer._verify_xformers_memory_efficient_compat` to a no-op and make the model config build with
`memory_efficient=False` (for example wrap `audiocraft.models.builders.get_lm_model` to set `cfg.transformer_lm.memory_efficient = False`,
or check what the forward path does when it is False). Read `audiocraft/modules/transformer.py` and `models/builders.py` in the venv
first and pick the smallest patch that works for MusicGen, AudioGen, MAGNeT and multi-band diffusion. Only patch when xformers' ops
really fail to import, so a machine where they work keeps using them.

**How to reproduce without the app's logs** (the engine hides the error; the tab's code is what you call)
Run in the repo root, with the venv's python, a small script that does
`PYTHONPATH=. TTS_WEBUI_DECORATORS='{"outer":{"extensions":[],"disabled_names":[]},"inner":{"extensions":[],"disabled_names":[]}}'`,
imports `tts_webui_extension.musicgen.main`, builds `gr.Blocks()` around `extension__tts_generation_webui()`, launches on a spare
port with `show_error=True, prevent_thread_lock=True`, then `gradio_client.Client(...).predict(text=..., melody=None,
model_name="facebook/musicgen-small", duration=1, topk=250, topp=0, temperature=1, cfg_coef=3, seed="3",
use_multi_band_diffusion=False, api_name="/musicgen")`. Same for `/magnet` (check its parameters with `view_api`).
Use the small model and 1 second. The export `TTS_WEBUI_DECORATORS` stands in for what the launcher hands the engine.

**Then, the part the user can see**
When a generation fails, the page should show the engine's error text. Today the host route (`musicgen` in
`core/react_ui_backend/gradio.go`, via `gradioPredict`) answers a plain 500 and the page format's `generate`/`HyperParameters`
shows nothing. Find where a failed `ext:generate` is reported (`frontend/src/schema-ui/runtime.tsx` has an `error` state;
check the Renderer shows it) and make the error body reach the user, without exposing more than the message.

**Installing the fix in this app**
Push the tab fix to main of both repos (rsxdalv/tts_webui_extension.musicgen and .magnet, bump to 0.1.2, no PR; the user has
approved pushing to main there). To get it into the installed venvs use the app's API on the control port 7999: stop the engine
(`POST /api/go-data/engines/<pkg>/stop` with `Content-Type: application/json`, body `{}`), copy or reinstall
(`POST /api/go-data/extensions/install` with `{"package_name": "..."}`), start it
(`POST /api/go-data/engines/<pkg>/open`). The normal port 7770 refuses installs.

**Rules from the user**
- Never download anything large (models, wheels) without asking first. Last time a generation call pulled 400 MB of a model
  unannounced and the user was angry. A 1-second generation with the already-cached small model is fine; MAGNeT's models are not
  cached, so ask before running MAGNeT generations, or test it only up to the point that does not download.
- Commit only your own files from the shared checkout with a private index (see memory: partial-staging-shared-checkout). Other
  sessions have uncommitted work in the same tree. Co-Authored-By line at the end of commits.
- Board: a top card for this goal (`board task create ... -m` as in CLAUDE.md), say its id, set Review when done.
- Report what you checked and what you did not. If the skip-xformers patch does not work, say why and stop; the fallback is to
  pin xformers==0.0.35 (uv would swap 0.0.36 and download one package, size unknown) which is the user's call.

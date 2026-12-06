# Meta AudioGen: can we integrate it, and where

**Verdict: already integrated as a model choice; blocked at run time by the same xformers failure as MusicGen; license is non-commercial, so keep it opt-in with a notice.**
AudioGen (`facebook/audiogen-medium`) is already offered inside the Musicgen extension (`tts_webui_extension.musicgen`), in the extension's page and
in our React page. Nothing to add for the model itself. Two things stand between it and a working sound-effects model: the xformers/mslk import failure
(card LAB-139, prompt `documentation/core-rewrite/MUSICGEN-XFORMERS-PROMPT.md`), and the CC BY-NC 4.0 weights. No other backend is available.

Checked 2026-12-06. Nothing was built, installed, downloaded or run; only HTTP reads of public pages and APIs, and reading code in the repo and in the
installed venv `.venvs/tts_webui_extension.musicgen`.

## What it is

- AudioGen v2 from Meta FAIR, part of AudioCraft. 1.5B-parameter autoregressive transformer over a 16 kHz EnCodec tokenizer (4 codebooks, 50 Hz,
  delay pattern), same architecture as MusicGen. Text to sound effects and ambience, **mono, 16 kHz**. Not the model from the 2022 paper; the model card says so.
- Trained on **10 s** clips. Longer generation works by sliding window (`set_generation_params(extend_stride=2)`, `audiocraft/models/audiogen.py`). Our page's
  Duration slider goes to 360 s (`ui/page.json`, `musicgen.test.ts`), which is far past what the model was trained for.
- Limits from the model card: no realistic vocals, English prompts, needs prompt engineering. Training data includes AudioSet subset, BBC sound effects,
  AudioCaps, Clotho, VGG-Sound, FSD50K and several commercial SFX bundles (Sonniss, WeSoundEffects, Odeon).
- Size on Hugging Face (public, **not gated**, API `gated: false`): `state_dict.bin` 3,678,455,287 bytes + `compression_state_dict.bin` 235,740,815 bytes, about **3.9 GB**.
- Hardware: AudioCraft's `docs/AUDIOGEN.md` says a GPU with at least **16 GB** for inference on the medium (1.5B) models. That is the doc's number; our loader
  uses fp16 on CUDA and float32 on CPU (`loaders.py::load_lm_model`), so a smaller card or a (slow) CPU run is plausible but **unmeasured here**.

## License

| Part | License | Source |
|---|---|---|
| AudioCraft code (incl. AudioGen code) | MIT | `LICENSE` in facebookresearch/audiocraft |
| `facebook/audiogen-medium` weights | **CC BY-NC 4.0** | HF card front matter `license: cc-by-nc-4.0`; AudioCraft `model_cards/AUDIOGEN_MODEL_CARD.md` ("Code is released under MIT, model weights are released under CC-BY-NC 4.0"); `LICENSE_weights` is the CC BY-NC 4.0 text |
| `tts-webui.audiocraft` (the pip package the extension depends on) | a fork of the above; same split | `pyproject.toml` of the extension |
| Our extension `tts_webui_extension.musicgen` | MIT (extension code only) | `extensions.json` |

So the table's "Commercial: No (non-commercial only)" is right for the weights. Also note the model card's *intended use*: research and
machine-learning amateurs; "should not be used on downstream applications without further risk evaluation". That is guidance, but it points the same way.

`documentation/core-rewrite/ABOUT-FINDINGS.md` already records that `extensions.json` says MIT for musicgen while the weights are CC BY-NC; the About page
`frontend/public/about-library/musicgen.json` says "Weights under CC-BY-NC 4.0" for AudioGen.

### What that means for this app (factual, not legal advice)

- CC BY-NC 4.0 allows copying, redistributing and adapting for **non-commercial** purposes. It defines NonCommercial as "not primarily intended for or directed
  towards commercial advantage or monetary compensation". The Creative Commons wiki says this turns on the *use*, not on who the user is. (Sources below.)
- What we ship matters separately from what the user does. Today the app **does not bundle** the weights: the user's machine downloads them from Hugging Face
  on first use (the `musicgen_audiogen` model folder under `data/models/` is empty, only `.gitkeep`; `facebook/musicgen-small` is the only one in the HF cache).
  The app itself is code (ours plus MIT AudioCraft).
- A **"non-commercial notice + user-initiated download"** posture is the usual one for apps that offer such weights: the model is not preinstalled, is never
  enabled by default, the picker labels it "non-commercial (CC BY-NC 4.0)", the download names the license and links the model card, and the user decides.
  This puts the license duty on the person using the output (a user who sells game audio made with it is the one using it commercially). It does **not**
  turn the weights into something commercial use is allowed for, and I did not find a source that settles whether a *paid* app that offers the download
  is itself "commercial use". If the app is sold, that is a question for whoever owns the product, not for this note.
- Another runtime shows the stricter posture: Vokra's GGUF of AudioGen is labelled "Non-commercial" and its runtime refuses to load such weights unless a
  research flag is set. We do not need to copy that, but it is the other end of the range.
- Compare with the alternatives in the same folder: MOSS-SoundEffect v2 is Apache-2.0 and Stable Audio 3 is under Stability's community license (see their
  notes), so for a *commercially safe* SFX default AudioGen is the weakest choice.

## Engines and backends

| Backend | Status | Notes |
|---|---|---|
| **Python extension via uv: `tts_webui_extension.musicgen`** | **Present in the code, not working at run time** | `musicgen_tab.py::load_model` loads `AudioGen.get_pretrained("facebook/audiogen-medium")` and `generate` has an AudioGen branch (no tokens, no melody, multi-band diffusion skipped with a NOTICE). Model list entry "Audiogen (sound effects)" in `ui/page.json`. Our frontend has it too: `frontend/src/components/MusicgenModelSelector.tsx` (`Audiogen`, model group `musicgen_audiogen`), `frontend/src/pages/tools/model_downloader.tsx`, `frontend/src/ext-pages/musicgen.test.ts` (asserts the model list includes it). Host route is the same `POST /api/gradio/musicgen` (`core/react_ui_backend/gradio.go:810`, passes `model_name`). |
| New `tts_webui_extension.audiogen` | Not needed | It would need the same venv (`tts-webui.audiocraft`, torch 2.11 cu126) and the same xformers fix. A separate extension only buys its own page and its own license notice; a model option inside Musicgen already does the job. A dedicated SFX page can still be a React page over the same route (that is what the page format allows). |
| audio.cpp (GGUF runtime) | **No** | `core/internal/platform/audiocpp/modelsearch/catalog.json` and `models.generated.json` have no AudioGen family (grep of `core/` finds none). The SFX families there are MOSS-SoundEffect v2, Stable Audio 3 and ControlFoley. Also, the platform runs only the `tts` task today (`AUDIOCPP-ROOT.md`, section on tasks). A web search found no AudioGen entry in the upstream audio.cpp model list (one search, so not proof). |
| ONNX platform (`platforms/onnx`, `core/internal/platform/onnx`) | **No** | The catalog maps HF `text-to-audio` to task `audio-gen`, but a web search found **no ONNX export** of audiogen-medium (only Stable Audio 3 Medium has one). An export is also not trivial: autoregressive 1.5B LM with a delay pattern, KV cache, CFG, EnCodec decoder. |
| Other runtimes | A third-party **Vokra GGUF** exists (`vokra/audiogen-medium`, 3.5 GB, cc-by-nc-4.0) but needs the Vokra runtime, which this app does not have. No llama.cpp or transformers route found (Transformers supports MusicGen, not AudioGen, as far as I could see: unverified). | Not worth a new runtime for a non-commercial model. |

## Does it run today? (what is known, what is not)

- The musicgen engine starts and says "ready", but every generate returns `500` because `MusicGen.get_pretrained` fails with
  `ImportError: xformers is not installed` (xformers 0.0.36 is installed but `xformers.ops` needs `mslk`, and the venv's `mslk` is an empty 0.0.0 placeholder).
  Diagnosis is in `MUSICGEN-XFORMERS-PROMPT.md`; the venv confirms it: `mslk-0.0.0.dist-info` has no module.
- **For AudioGen specifically this is not verified.** `audiocraft/models/loaders.py::load_lm_model` calls `set_efficient_attention_backend("xformers")` and
  `_verify_xformers_memory_efficient_compat()` runs in `StreamingMultiheadAttention.__init__` only when the checkpoint's `cfg.transformer_lm.memory_efficient`
  is true. AudioGen follows the MusicGen architecture, so it very likely is, but that flag lives inside the 3.7 GB checkpoint, which I did not download.
  Expect the same failure and the same fix (make `memory_efficient=False` and use PyTorch attention, only when the xformers import fails).
- Not checked: whether our page handles AudioGen's mono 16 kHz output and the missing `tokens` (the extension returns `tokens=None`; the generate wrapper
  `decorator_save_musicgen_npz` may expect tokens: read `musicgen_tab.py` decorators before trusting "save .npz" for AudioGen). This is a likely small bug, **unverified**.

## Gaps

1. xformers fix (LAB-139). Same patch for MusicGen, MAGNeT and AudioGen. Then one real run of AudioGen (3.9 GB download, **needs Rob's go**: he has said not to re-download big models in a loop; this would be the first and only one).
2. Duration slider: for AudioGen the useful range is 1 to 10 s (trained on 10 s); beyond that it runs the sliding-window extension, with quality unknown. Cap or hint in the page when `facebook/audiogen-medium` is chosen.
3. License surface in the app: the model picker label "Audiogen (sound effects)" does not say non-commercial. The About page does. Add "non-commercial" to the label or an info line, and show it in the download step. The same applies to every MusicGen weight (also CC BY-NC 4.0, `ABOUT-FINDINGS.md`), so this is one change for the whole page, not an AudioGen one.
4. `extensions.json` license field says MIT for musicgen (already in `ABOUT-FINDINGS.md`).
5. Output handling: check that a `tokens=None` result and mono 16 kHz audio save, play and "send to DAW" fine (see `DAW-PLAN.md` for the DAW's sample-rate handling). Unverified.
6. Hardware: no measured VRAM or CPU speed; the doc's 16 GB figure may scare off 8 to 12 GB users who could run it in fp16.

## Next steps

1. Let the LAB-139 xformers fix land first (it is the blocker for AudioGen too); then run one 3 s generation of AudioGen and record VRAM and time. Files: `tts_webui_extension/musicgen/musicgen_tab.py` in `rsxdalv/tts_webui_extension.musicgen`.
2. In the same extension and in `ui/page.json` (and `ui-src/page.tsx`): label the AudioGen option "non-commercial", clamp Duration to 10 s for it.
3. Do not spend effort on audio.cpp, ONNX or a separate extension for AudioGen. For sound effects with a commercial license, send the effort to MOSS-SoundEffect v2 (audio.cpp, Apache-2.0) and Stable Audio 3 small-sfx; see the sibling notes in this folder.
4. Keep AudioGen out of any default, preinstalled or "recommended" list; keep it as an explicit download.

## Sources

- HF model card, `facebook/audiogen-medium` (license, size, usage): https://huggingface.co/facebook/audiogen-medium
- HF API, file sizes and `gated: false`: https://huggingface.co/api/models/facebook/audiogen-medium?blobs=true
- AudioGen model card (license sentence, training data, 10 s, intended use): https://github.com/facebookresearch/audiocraft/blob/main/model_cards/AUDIOGEN_MODEL_CARD.md
- AudioGen docs (16 GB GPU, 16 kHz, API): https://github.com/facebookresearch/audiocraft/blob/main/docs/AUDIOGEN.md
- AudioCraft `LICENSE` (MIT) and `LICENSE_weights` (CC BY-NC 4.0): https://github.com/facebookresearch/audiocraft/blob/main/LICENSE , https://github.com/facebookresearch/audiocraft/blob/main/LICENSE_weights
- Vokra GGUF of AudioGen (non-commercial label, 3.5 GB): https://huggingface.co/vokra/audiogen-medium
- CC BY-NC 4.0 deed and legal code: https://creativecommons.org/licenses/by-nc/4.0/deed.en , https://creativecommons.org/licenses/by-nc/4.0/legalcode
- CC wiki, NonCommercial interpretation: https://wiki.creativecommons.org/NonCommercial_interpretation
- The extension's code (read from `main`): https://github.com/rsxdalv/tts_webui_extension.musicgen
- Repo: `documentation/core-rewrite/MUSICGEN-XFORMERS-PROMPT.md`, `ABOUT-FINDINGS.md`, `AUDIOCPP-ROOT.md`, `frontend/public/about-library/musicgen.json`, `frontend/src/components/MusicgenModelSelector.tsx`, `core/react_ui_backend/gradio.go`.

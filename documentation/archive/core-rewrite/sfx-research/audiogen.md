# Meta AudioGen: can we integrate it, and where

**Verdict: already integrated as a model choice; blocked at run time by the same xformers failure as MusicGen; license is non-commercial, so keep it opt-in with a notice.**
AudioGen (`facebook/audiogen-medium`) is already offered inside the Musicgen extension (`tts_webui_extension.musicgen`), in the extension's page and
in our React page. Nothing to add for the model itself. Two things stand between it and a working sound-effects model: the xformers/mslk import failure
(card LAB-139, prompt `documentation/archive/core-rewrite/MUSICGEN-XFORMERS-PROMPT.md`), and the CC BY-NC 4.0 weights. No other backend is available.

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

`documentation/archive/core-rewrite/ABOUT-FINDINGS.md` already records that `extensions.json` says MIT for musicgen while the weights are CC BY-NC; the About page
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

## Footprint

Rob's machine for reference: GTX 1070, 8 GB (`nvidia-smi` here). Labels: **published** = in a source below; **derived** = arithmetic from published sizes; **estimate** = mine, unmeasured; **not stated** = nobody published it.

**Disk**

| Part | Size | Label |
|---|---|---|
| `facebook/audiogen-medium` `state_dict.bin` (the LM) | 3,678,455,287 B (3.68 GB) | published (HF API) |
| `compression_state_dict.bin` (EnCodec 16 kHz) | 235,740,815 B (0.24 GB) | published (HF API) |
| T5 text encoder: **t5-large** (`T5Conditioner`; AudioCraft's `config/conditioner/text2sound.yaml` names `t5-large`, and the MLX port's card says "T5-large, d_model=1024, 24 layers") | `t5-large` `model.safetensors` 2,950,736,730 B (2.95 GB) | published sizes; that the *released checkpoint* uses t5-large is from the training config and the MLX card, not from the checkpoint itself (not downloaded) |
| **Total download** | **about 6.9 GB** (3.68 + 0.24 + 2.95) | derived |

`T5EncoderModel.from_pretrained("t5-large")` fetches the whole T5 file (encoder and decoder) although only the encoder (about 1.3 GB in fp32) is kept in memory. The
extension today says nothing about the T5 download, so the first run silently pulls the extra 2.95 GB into the Hugging Face cache (MusicGen uses t5-base, 0.89 GB, so a
user with only MusicGen has not got it). `facebook/audiogen-medium` is the **only** released AudioGen checkpoint: AudioCraft's docs say "1 pre-trained model", and the
Hugging Face search by author `facebook` returns only that one. Other "AudioGen" repos are re-packagings (Vokra GGUF, MLX) or a different model (Dasheng-AudioGen).

**Memory**

- Published: AudioCraft's `docs/AUDIOGEN.md` says "a GPU with at least 16 GB of memory for running inference with the medium-sized models (~1.5B parameters)". Nothing else is stated by Meta (RAM: not stated).
- Our loader (`audiocraft/models/loaders.py`, `builders.py`): LM `dtype` is **float16 on CUDA, float32 on CPU**. The T5 encoder stays float32 on its device and runs under autocast when the checkpoint config asks for it.
- Derived/estimate for CUDA, fp16: the checkpoint file is 3.68 GB (the stored dtype is not known to me; 1.5B parameters in fp16 would be 3.0 GB), plus T5 encoder about 1.3 GB, plus EnCodec about 0.1 GB, so **weights about 4.5 to 5 GB**. The KV cache is small (about 0.3 GB for 10 s with the doubled classifier-free-guidance batch). With activations and the CUDA context, a **peak around 5.5 to 6.5 GB: estimate, unmeasured**. The docs' 16 GB looks like a safe upper bound, not a measured need.
- Estimate for CPU, fp32: the LM doubles to roughly 6 to 7.5 GB, plus T5 and EnCodec, so **about 8 to 10 GB of RAM**, estimate.
- **Fits a GTX 1070 8 GB?** On memory, plausibly yes (estimate above, about 1.5 to 2.5 GB spare), if nothing else holds the GPU (the DAW, other engines: one model loaded at a time is the app's rule). Two risks, both **unverified**: (a) Pascal cards run fp16 arithmetic at a small fraction of fp32 speed, so fp16 may be slow there; (b) the venv's torch 2.11+cu126 must still ship Pascal (sm_61) kernels. A real run on the 1070 is the only way to know, and is the same single 3.9 GB (plus 2.95 GB T5) download as in "Gaps".

**Speed (real-time factor, seconds of compute per second of audio)**

- Published: none. The model card only says the design has "50 auto-regressive steps per second of audio", which is why it is faster than the paper's model. No RTF, no tokens/s, no hardware table: **not stated**.
- Derived: 10 s of audio is 500 AR steps, each a forward pass of the 1.5B LM over a batch of 2 (CFG, `cfg_coef` 3). Decoding is memory-bound, so the floor is weights read per step: about 3 GB at 256 GB/s on a 1070 is roughly 12 ms per step.
- **Estimate, not measured:** with PyTorch overhead, about **0.5 to 1 RTF on a modern GPU** (5 to 10 s for a 10 s effect) and **about 1.5 to 4 RTF on the 1070** if fp16 behaves (15 to 40 s for 10 s); CPU much slower (more than 5 RTF). Treat these as guesses to be replaced by one timed run after the xformers fix. For sound effects of 2 to 5 s the wait is seconds to a minute, not an obstacle by itself.

## Test status and verified numbers (2026-12-06, epic/sfx, GTX 1070 8 GB, torch 2.11+cu126)

**Verified by a real run** (Musicgen venv, patched; `facebook/audiogen-medium`, 3 clips of 3 s, CFG 3):

| What | Result |
|---|---|
| Does it generate? | **Yes**, with `patches/audiocraft-torch-attention.patch`. The first run died on a second xformers import (`LowerTriangularMask` in `_get_mask`), so the patch also stubs that marker class; with it, `musicgen-small` (2 clips, 2 s) and AudioGen both generate |
| Output | 16 kHz **mono**, 48,000 samples per 3 s clip, not silent. Peaks 0.019 ("dog barking in the distance", quiet: rms 0.0023), 0.085 ("footsteps on gravel"), 0.45 ("glass breaking") |
| **RTF on the 1070** | **4.4 to 4.7** (13.2 to 14.2 s for 3 s of audio); `musicgen-small`: 2.0 to 2.4. Slower than the 1.5 to 4 estimate; a 3 s effect takes about 14 s |
| **VRAM** | **5.06 GB after load, 5.23 GB peak allocated (5.49 GB reserved)**. Fits the 8 GB card with about 2.5 GB spare. The LM loads as **float32 on CUDA** (not fp16 as assumed above), so Pascal's slow fp16 does not matter here |
| Load time | 3,755 s, almost all of it the first-time download (audiogen state dict + t5-large); a warm load was not timed |
| Disk | cache now holds `models--facebook--audiogen-medium`, `models--t5-large`, as predicted (about 6.9 GB) |
| RAM peak | **not measured** (psutil missing in the venv) |

So the "Footprint" estimates above are superseded by this table where they differ (LM dtype, VRAM, RTF).

- **Shipped (2026-12-09):** the fix is on `main` of `rsxdalv/tts_webui_extension.musicgen` (`7114ee1`) and `.magnet` (`050e396`), version **0.1.3**, and installed through the app's install route. Use 0.1.3, not 0.1.2: 0.1.2 (and `patches/audiocraft-torch-attention.patch`, now history) used audiocraft's `"torch"` backend, which turns **any** mask into causal attention and so silently broke MAGNeT's local mask. 0.1.3 keeps audiocraft's xformers code path and supplies `memory_efficient_attention` through PyTorch with the mask; on a small CPU check it matches audiocraft's plain attention (causal, full, local mask; max difference 1.2e-7).
- **Verified through the app routes** (`POST /api/gradio/...`, 0.1.3): `musicgen-small` 2 s (32 kHz mono), `audiogen-medium` 3 s (16 kHz mono), `magnet-small-10secs` 10 s (32 kHz mono, downloaded for this: 0.84 GB + 0.24 GB). Files are 16-bit WAV. Nobody has listened to them.
- **Errors on the page:** the host adds `X-Engine-Error` to a failed engine call and extension pages show it (commit `83e6ff22`, covered by tests). The dev app that was running at the time still had an interim build, so this was not seen live: restart it. The older built-in React pages still show nothing.
- The picker now says AudioGen is non-commercial, with the CC BY-NC 4.0 line under it.
- Corrections: the cached `musicgen-small` lacked `compression_state_dict.bin` (downloaded now); importing `audiocraft` pip-installs the spaCy model `en_core_web_sm` (about 12 MB) on first use.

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

## About page

AudioGen gets its **own** page, `frontend/public/about-library/audiogen.json` (checked with `npx vite-node scripts/check-about.mjs audiogen`: schema ok, all 6 links ok).
Reason, from `ABOUT-LIBRARY.md`: a page belongs to a model family, not to the way it runs; AudioGen is a different model from MusicGen (sound effects, 16 kHz, own
model card, own paper), like MAGNeT, which is also its own family although it ships in a separate extension. `musicgen.json` already mentions AudioGen three times
(summary, a weights link, a note) and each is still correct, so it is left unchanged. The page carries the non-commercial wording (code MIT, weights CC-BY-NC 4.0,
a `caution`). It does **not** say "currently failing on xformers": a library file is shipped text and would go stale the day LAB-139 lands; that state lives here.

**Wired (2026-12-06):** the About link on the menu entry of the Musicgen extension shows **both** pages, "About MusicGen" then "About AudioGen". AudioGen is a model
option inside the one `tts_webui_extension.musicgen` entry and has no menu entry of its own, and a package joins one family only (`auxOf` in
`frontend/src/functions/merged.ts` finds the family by `variants[].pkg`), so: `frontend/src/data/families.ts` has a row `["audiogen", "AudioGen", ..., []]` (no
package, so the family exists and `/about/audiogen` resolves) and a new optional `Family.aboutAlso` (`ABOUT_ALSO = { musicgen: ["audiogen"] }`); `auxOf` returns it as
`aboutAlso`, `MergedEntry.aboutAlso` carries it and `submenuOf` lists it after the main About link. The entry in the Python catalog and the page's own inference
view are untouched. A test in `merged.test.ts` covers it (merged, audio.cpp, ONNX and about tests all pass); the app was not opened in a browser.

## Next steps

1. Let the LAB-139 xformers fix land first (it is the blocker for AudioGen too); then run one 3 s generation of AudioGen and record VRAM and time. Files: `tts_webui_extension/musicgen/musicgen_tab.py` in `rsxdalv/tts_webui_extension.musicgen`.
2. In the same extension and in `ui/page.json` (and `ui-src/page.tsx`): label the AudioGen option "non-commercial", clamp Duration to 10 s for it.
3. Do not spend effort on audio.cpp, ONNX or a separate extension for AudioGen. For sound effects with a commercial license, send the effort to MOSS-SoundEffect v2 (audio.cpp, Apache-2.0) and Stable Audio 3 small-sfx; see the sibling notes in this folder.
4. Keep AudioGen out of any default, preinstalled or "recommended" list; keep it as an explicit download.

## Sources

- T5 sizes: https://huggingface.co/api/models/t5-large?blobs=true , https://huggingface.co/api/models/t5-base?blobs=true
- AudioCraft text-to-sound conditioner config (t5-large): https://github.com/facebookresearch/audiocraft/blob/main/config/conditioner/text2sound.yaml
- MLX port card (T5-large, 10 s, 4 codebooks): https://huggingface.co/mlx-community/audiogen-medium-mlx
- HF model card, `facebook/audiogen-medium` (license, size, usage): https://huggingface.co/facebook/audiogen-medium
- HF API, file sizes and `gated: false`: https://huggingface.co/api/models/facebook/audiogen-medium?blobs=true
- AudioGen model card (license sentence, training data, 10 s, intended use): https://github.com/facebookresearch/audiocraft/blob/main/model_cards/AUDIOGEN_MODEL_CARD.md
- AudioGen docs (16 GB GPU, 16 kHz, API): https://github.com/facebookresearch/audiocraft/blob/main/docs/AUDIOGEN.md
- AudioCraft `LICENSE` (MIT) and `LICENSE_weights` (CC BY-NC 4.0): https://github.com/facebookresearch/audiocraft/blob/main/LICENSE , https://github.com/facebookresearch/audiocraft/blob/main/LICENSE_weights
- Vokra GGUF of AudioGen (non-commercial label, 3.5 GB): https://huggingface.co/vokra/audiogen-medium
- CC BY-NC 4.0 deed and legal code: https://creativecommons.org/licenses/by-nc/4.0/deed.en , https://creativecommons.org/licenses/by-nc/4.0/legalcode
- CC wiki, NonCommercial interpretation: https://wiki.creativecommons.org/NonCommercial_interpretation
- The extension's code (read from `main`): https://github.com/rsxdalv/tts_webui_extension.musicgen
- Repo: `documentation/archive/core-rewrite/MUSICGEN-XFORMERS-PROMPT.md`, `ABOUT-FINDINGS.md`, `AUDIOCPP-ROOT.md`, `frontend/public/about-library/musicgen.json`, `frontend/src/components/MusicgenModelSelector.tsx`, `core/react_ui_backend/gradio.go`.

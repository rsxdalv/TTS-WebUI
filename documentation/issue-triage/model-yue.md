# Issue triage: YuE

Checked 2026-12-09. Read only: nothing downloaded or run. Builds on [498-yue.md](../archive/core-rewrite/model-requests/498-yue.md) (2026-12-07), whose main claims still hold.

| issue | verdict | effort | one line |
|---|---|---|---|
| [#498](https://github.com/rsxdalv/TTS-WebUI/issues/498) | add (low priority) | M | The v1 blockers are gone: audio.cpp runs YuE2 from GGUF, but the app does not offer it yet. |

## #498 adding YuE

**Today.** Not served, released or not.
- v1.5.2: no YuE extension in `extensions.json` or `extensions.external.json`.
- `origin/main` and `epic/sfx`: `yue2` is in the search catalog (`core/internal/platform/audiocpp/modelsearch/catalog.json:17210`) but not in `core/internal/platform/audiocpp/models.generated.json`, and has no studio page in `frontend/src/audiocpp-ui/families/`.

**The issue's complaints** (modified vocos, 1.75 GB clone, no package) are about YuE v1, now on the [`YuE-v1` branch](https://github.com/multimodal-art-projection/YuE/tree/YuE-v1). [Upstream `main`](https://github.com/multimodal-art-projection/YuE) is YuE2, a pip package; not archived, last push 2026-11-01.

**Facts.**
- Licence: code Apache-2.0; weights CC BY-NC 4.0 plus a creator permission (individuals may monetize outputs; companies need a licence).
- Download ([audio-cpp/Yue2-3B-GGUF](https://huggingface.co/audio-cpp/Yue2-3B-GGUF)): Q8_0 4.26 GB + F16 VAE 0.27 GB (Q4_0 2.67 GB, BF16 7.26 GB).
- VRAM: upstream's Python route states 24 GB NVIDIA. No figure found for the audio.cpp build. A [different GGUF runtime](https://huggingface.co/ldov/YuE2-GGUF) reports 5.8 GB peak for a 65 s song at Q8 (search summary, not confirmed).
- Languages: audio.cpp's spec lists `en` only; others unconfirmed.

**Cheapest way** (not Python): add `yue2` to the generator's `-add-family` (command at `documentation/archive/core-rewrite/AUDIOCPP-ROOT.md:62`), make the install include the VAE (the default package lists only the main GGUF and sidecars, `catalog.json:17233`), require `style`, hide the server-path options, add a studio page. Details in section 5 of the earlier note.

**Worth it?** Moderately. ACE-Step already covers lyrics-to-song (MIT in the audio.cpp list, extension in v1.5.2), so this is a second song model, not a gap. Speed on an 8 GB card under Vulkan is unknown; try one run before building the page.

**Draft reply**

> The problems described here belong to YuE v1. Upstream has since released YuE2, and audio.cpp runs it from GGUF (about 4.5 GB with the VAE, English lyrics plus a style prompt), so no Python integration is needed. The app does not offer it yet; keeping this open to add it as an audio.cpp model. Weights are CC BY-NC 4.0 with a creator permission (companies need a licence). For songs today, use ACE-Step.

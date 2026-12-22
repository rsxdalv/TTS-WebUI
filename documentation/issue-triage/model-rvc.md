# Issue triage: RVC and voice conversion

Checked 2026-12-09 against `origin/main` (058345ce, Go rewrite) and release `v1.5.2`. Read from source only; nothing was run or downloaded.

| issue | verdict | effort | one line |
|---|---|---|---|
| #593 Seed-VC | add | S | Installable through audio.cpp on main (unreleased), never run; one real run, then close. |
| #474 GPT-SoVITS breaks RVC | close-fixed | | GPT-SoVITS has its own venv, also in v1.5.2; the faulty line is still in the fork. |
| #447 RVC mic input | close-fixed | | React input records on main (unreleased); v1.5.2 has the mic only on the Gradio tab. |
| #442 Auto-match index | fix | S | Not there; pick the `.index` next to the model inside the RVC extension. |
| #228 RVC training | close-duplicate | | Same request as #124. |
| #124 RVC training | keep | L | No training UI; the catalog entry is "planned" and its repo does not exist. Point to Applio. |

## #593 Seed-VC

- Earlier research: `documentation/archive/core-rewrite/model-requests/593-seed-vc.md`.
- On main: package `audiocpp_seed_vc_mlx_q8_0` (task `vc`, `core/internal/platform/audiocpp/generated_test.go:92`), page `frontend/src/audiocpp-ui/families/seed_vc.tsx`. Neither is in v1.5.2.
- 2976 MB (Q8), GPL-3.0, VRAM and speed unmeasured. Languages not confirmed.
- Upstream https://github.com/Plachtaa/seed-vc is now **archived** (last push 2025-04-20), so do not build a Python extension for it. The `not planned` label no longer fits.

Draft reply (post after a successful run and a release):
> Seed-VC is now available through audio.cpp: install "Seed-VC" from Extensions (about 3 GB, no Python environment) and give it a source clip and a clip of the target voice. Until then, Chatterbox voice conversion does the same job without training.

## #474 GPT-SoVITS breaks fairseq

- `tts_webui_extension.gpt_sovits` is `"proxy": "native"` in `extensions.json` on main and v1.5.2, which installs it into `.venvs/<package>` (`tts_webui/extensions_loader/interface_extensions.py:27-34` at v1.5.2). Its global patch no longer reaches RVC.
- The bug itself remains: `rsxdalv/GPT-SoVITS` v2.6.4 replaces `F.multi_head_attention_forward` (`AR/modules/activation.py:17`) and `patched_mha_with_cache.py:257` calls `_in_projection`, which lines 2-7 do not import. One-line fix in the fork, optional.
- Old installs that still have `gpt_sovits` in the main environment would still hit it.

Draft reply:
> Fixed by isolation: GPT-SoVITS now installs into its own environment, so it can no longer patch the attention code RVC uses. If you installed it long ago into the main environment, uninstall it there and install it again from Extensions.

## #447 Microphone input

- Main: the RVC page's `FileInput` renders the host `AudioInput` (`frontend/src/schema-ui/Renderer.tsx:385`), which has Upload and Record (`frontend/src/components/audio/EnhancedAudioInput.tsx:148`). Not tried in a browser.
- v1.5.2: React `AudioInput` has no recorder; the Gradio tab's `gr.Audio` (extension `rvc_tab.py:217`) does by default.

Draft reply (post with the next release):
> The new UI's audio input now has a Record tab next to Upload, including on the RVC page. On 1.5.2, use the Gradio RVC tab, which records from the microphone.

## #442 Automatic index match

- Model and index are independent menus (extension `ui-src/page.tsx`, `rvc_tab.py:163-175`).
- The lists glob `checkpoints/**/*.pth` without `recursive=True` (`rvc_tab.py:115-126`), so each voice already has to sit in its own subfolder. That makes "use the `.index` in the model's folder" unambiguous when there is one.
- Cheapest: an "Auto" index choice resolved in `run_rvc`; it covers Gradio, React and workflows at once.

Draft reply:
> Not there yet. Planned approach: keep each voice's `.pth` and `.index` in its own folder under `data/models/rvc/checkpoints`, and the app picks that index when you choose the model.

## #228 and #124 RVC training

- `extensions.json` lists `rvc_training` under `planned` with "The extension repository does not exist yet".
- audio.cpp RVC is conversion with packaged voices only; it cannot load your own `.pth` (`frontend/src/audiocpp-ui/families/rvc.tsx`).
- Upstream: https://github.com/IAHispano/Applio (MIT, pushed 2026-12-08), https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI (MIT, pushed 2026-08-04). Training VRAM and base-model download size not confirmed.
- Not worth building a training UI: Applio does it and its output files work here. #124 also asked about upscaling: Resemble Enhance and AP-BWE are in the catalog now.

Draft reply for #228:
> Closing as a duplicate of #124, where RVC training is tracked.

Draft reply for #124:
> There is still no training UI here. For now, train in Applio (https://github.com/IAHispano/Applio) or the original RVC WebUI, then put the `.pth` and `.index` in a folder under `data/models/rvc/checkpoints` and convert on the RVC page. For the upscaling question: Resemble Enhance and AP-BWE are now installable from Extensions.

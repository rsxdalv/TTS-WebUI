# Issue triage: XTTS

| issue | verdict | effort | one line |
|---|---|---|---|
| [#598](https://github.com/rsxdalv/TTS-WebUI/issues/598) Which XTTS is used? | close-fixed | - | The XTTS extension already installs `coqui-tts`, the maintained Idiap fork; the earlier reply said otherwise. |
| [#594](https://github.com/rsxdalv/TTS-WebUI/issues/594) DeepSpeed for XTTS | close-wontdo | S-M if anyone does it | Already labelled "not planned"; the library has the switch, our extension does not pass it. |

Checked: this branch, `origin/main` (Go rewrite) and release v1.5.2. Nothing was installed or run.

## #598

- v1.5.2 and `origin/main` offer "XTTS" from [`xtts_rvc_ui@simple`](https://github.com/rsxdalv/tts_webui_extension.xtts_rvc_ui/blob/simple/pyproject.toml) (`extensions.json`), whose only dependency is `coqui-tts`, not `TTS`. It already was on 2025-09-16 (`setup.py` at `9e94e4b`), before the question. Released.
- "XTTS Fine-tuning" pins `coqui-tts==0.26.0` ([pyproject](https://github.com/rsxdalv/tts_webui_extension.xtts_ft_demo/blob/main/pyproject.toml)).
- The old XTTS-RVC-UI (`tabs_not_recomended`) also lists `coqui-tts` in `setup.py`. Its unused `requirements.txt` still says `TTS==0.21.1`, which is probably the source of the confusion.
- [idiap/coqui-ai-TTS](https://github.com/idiap/coqui-ai-TTS) is maintained (v0.28.0, 2026-10-19; MPL-2.0). `coqui-ai/TTS` had its last push on 2024-08-16. XTTS-v2 weights are non-commercial (CPML).
- Side note, not tested: `coqui-tts` is unpinned and its current `pyproject.toml` asks for `transformers>=4.57`, so a fresh install could move `transformers` under other extensions.

Draft reply:

> Correction to what I said earlier: the XTTS extension installs `coqui-tts`, the maintained fork from Idiap (https://github.com/idiap/coqui-ai-TTS), not the old `TTS` package. An old `requirements.txt` in the deprecated XTTS-RVC-UI still names `TTS`, but it is not what gets installed. Closing; please reopen if your install shows something else.

## #594

- `Xtts.load_checkpoint(use_deepspeed=...)` exists in the fork (`TTS/tts/models/xtts.py:680`, passed on at `:743`).
- Our extension loads through `TTS.api.TTS(...)` and never sets it (`tts_webui_extension/xtts_simple/main.py`, `get_xtts`). Adding it means loading the model class directly and shipping `deepspeed`, which is an extra native dependency; how well it installs on Windows was not checked.
- Alternative in the Go app (`origin/main`, not in v1.5.2): XTTS v2 through audio.cpp, q8 GGUF about 541 MB (`core/internal/platform/audiocpp/models.generated.json`). It passed a CPU smoke run (`documentation/audiocpp-validate/RESULTS.md`); speed and quality were not judged, so do not call it faster.

Draft reply:

> I am not planning to add DeepSpeed to XTTS. The underlying library supports it (`use_deepspeed` when loading the checkpoint), so a pull request against https://github.com/rsxdalv/tts_webui_extension.xtts_rvc_ui (branch `simple`) is welcome. Closing as not planned.

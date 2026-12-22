# Issue triage: F5-TTS

| issue | verdict | effort | one line |
| --- | --- | --- | --- |
| #467 F5-TTS trimming crashes (e5) | needs-info | S | No body or repro; the code it was filed against has since changed, and nothing was run to confirm either way. |

## #467

Checked: `rsxdalv/tts_webui_extension.f5_tts` `main` at `1ca4445` and upstream F5-TTS `1.1.10` (the pinned release), by reading only. Nothing was installed or run.

- The issue was opened by the maintainer on 2025-03-31 with a title only. What "(e5)" means is not recorded, and no other report of the crash turned up in this repo or the extension repo.
- Since then the extension has moved to newer upstream code (2025-04-13 and later) and is pinned to `F5-TTS@1.1.10` ([pyproject.toml](https://github.com/rsxdalv/tts_webui_extension.f5_tts/blob/main/pyproject.toml)).
- "Trimming" could mean any of three things, and the title does not say which:
  1. Automatic clipping of the reference clip to 12 s: upstream `preprocess_ref_audio_text` in [utils_infer.py](https://github.com/SWivid/F5-TTS/blob/1.1.10/src/f5_tts/infer/utils_infer.py) (pydub, so it needs ffmpeg).
  2. Manual trim with the scissors button on the Gradio audio input, which the extension's help text tells users to use.
  3. The "Remove Silences" option on the generated audio (`infer()` in `gradio_app.py`).
- No obvious crash is visible in 1 or 3.
- The audio.cpp F5 entry does not replace the extension: it offers only the Arabic Habibi package, and cuts long reference clips without a warning ([clone.md](../archive/audiocpp-studios/clone.md)).

To settle it: in the F5-TTS tab, upload a reference clip longer than 12 s, generate with "Remove Silences" on, then trim the clip with the scissors button and generate again. If none of that crashes, close.

Draft reply (when closing):

> This was filed without reproduction steps, and the F5-TTS extension has since moved to a newer upstream release (1.1.10). Closing for now. If trimming a reference clip or "Remove Silences" still crashes, please reopen with the console traceback and the length and format of the clip.

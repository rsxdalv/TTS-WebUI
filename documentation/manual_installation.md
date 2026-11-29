# Manual Installation Guide

The conda and `pip install -r requirements.txt` steps that used to be here are gone: the app has no main Python
environment (the Gradio host that ran in it was removed on 2026-11-29). Each engine runs in its own venv, made with uv
when you install it from the launcher's Extensions page.

What you need yourself:

- git
- Go 1.27, to build the launcher (the release zip ships it built)
- (Optional) NodeJS 22.9.0, to build the React UI (the zip ships it built)

The steps are in the "Manual installation" section of the [README](../README.md). Python, uv, ffmpeg and git for the
engines are fetched into the install folder by the launcher; the GPU/Chip is asked the first time an engine is installed.

Python tests of the `tts_webui` package: `pip install -e .[test]` and `pytest` (see `requirements.txt` for what they use).

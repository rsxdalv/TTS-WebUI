# installer_scripts

The micromamba installer that used to live here is gone: `start_tts_webui.*` in the project root start the Go launcher,
and engines are installed from its Extensions page, each into its own venv.

The folder stays because the launcher and the Go core use it: it marks a downloaded install, and it holds `logs/`
(install and tool logs) and `.gpu` (the GPU choice) when they exist.

@echo off

title TTS WebUI

rem Starts the app with the Go launcher. There is no installer step: engines are installed from the
rem launcher's Extensions page, each into its own venv (uv is fetched the first time).
cd /d "%~dp0"

if not exist tts-webui.exe (
    echo The launcher was not found here: tts-webui.exe.
    echo Download the TTS WebUI zip again ^(it contains the launchers^) or build it: cd core ^&^& go build -o ..\tts-webui.exe .\cmd\tts-webui
    pause
    exit /b 1
)

tts-webui.exe launch --start %*

pause

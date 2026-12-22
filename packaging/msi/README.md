# MSI installer for tts-webui.exe

Three ways to get TTS WebUI on Windows:

| | What it is | Where the app and its data go | How to remove it |
|---|---|---|---|
| Portable exe (GitHub release) | one file, nothing installed | the exe's own folder if it is empty, else `%LOCALAPPDATA%\TTS-WebUI` | delete the folder |
| MSI (GitHub release) | per-user install with Start menu and desktop shortcuts | program in `%LOCALAPPDATA%\Programs\TTS-WebUI`, data in `%LOCALAPPDATA%\TTS-WebUI` | Windows "Installed apps" |
| winget | `winget install tts-webui`; ships the portable exe | `%LOCALAPPDATA%\TTS-WebUI` | `winget uninstall` |

## Removing engines and models

Uninstalling the MSI asks whether to delete the engines and models too (No is the default; a fully silent
uninstall keeps them). The same step is a Start menu entry, and for any of the three:

```
tts-webui remove-engines [--root DIR] [--yes]
```

It deletes what can be downloaded again (`.venvs`, `cache`, `temp`, `engine-repos`, `data/model-cache` and the
uv, audio.cpp, ONNX and eSpeak folders under `platforms`). It keeps outputs, voices, favorites, settings, API
keys, `data/models` (it can hold your own voice models) and any model cache outside the install folder.

## Build

CI builds and install-tests it on every pull request that touches it (`.github/workflows/msi.yaml`), and the
`core-v*` release attaches `tts-webui-<version>-x64.msi` and `-arm64.msi`. Locally:

```powershell
dotnet tool install --global wix --version 5.0.2
./packaging/msi/build.ps1 -Version 3.1.0 -Exe path\to\tts-webui.exe -Out tts-webui.msi
```

WiX is pinned to v5; later versions come with a maintenance fee for some users.

## Not done

- The MSI is not code signed, so Windows warns about an unknown publisher.
- It does not add `tts-webui` to PATH: start it from the Start menu.
- winget still ships the portable exe. Pointing it at the MSI changes the installer type, which needs an
  upgrade test with an existing portable install first.
- The in-app update replaces the installed exe itself, so Windows' "Installed apps" keeps showing the version the
  MSI installed.

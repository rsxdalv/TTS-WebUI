# Where an install lives

## The problem

The launcher installs next to its own exe. winget runs a portable exe through a link in
`%LOCALAPPDATA%\Microsoft\WinGet\Links`, so 3.0.0 installs the whole app into that shared folder.

## Layout

| How it was installed | App, engines, venvs, config | Generated audio |
|---|---|---|
| winget, or the MSI | `%LOCALAPPDATA%\TTS-WebUI` | `Music\TTS WebUI` |
| zip, or a binary you downloaded | the folder it is in (unchanged) | inside that folder (unchanged) |
| any, with `--root DIR` | `DIR` | inside `DIR` |

- winget keeps the exe in its own folder, so `winget upgrade` never touches the data.
- AppData is not covered by Windows Search by default, so venvs are not indexed.
- Music rather than Documents: it is audio, and Documents is often synced to OneDrive.

## How the audio gets to Music

`outputs`, `favorites` and `collections` in the install folder are directory junctions into
`Music\TTS WebUI`. They are made whenever the install folder is `%LOCALAPPDATA%\TTS-WebUI`, including
when `--root` names it, as the MSI's shortcuts do. Every engine and API keeps using the same relative paths, including third-party
Python packages we cannot change. Junctions need no admin rights.

- A folder that already exists in the install folder is left alone; nothing is moved.
- If a junction cannot be made (for example Music is on a network share), a normal folder is used and
  the launcher logs a warning.
- `TTS_WEBUI_USER_DIR` overrides `Music\TTS WebUI`.
- `voices` stays in the install folder: the app ships sample voices there and updates overwrite them.

## What the exe carries

A release exe holds the web pages, the Python files and the sample voices (`core/internal/bundle`,
built with `-tags bundled`). It writes them into the install folder on the first run and whenever the
exe changes, so the two always match and nothing else has to be downloaded. The in-app update downloads
the new exe, checks its SHA256 and swaps it in on restart; a winget install is told to run
`winget upgrade` instead. Zip installs keep updating from the zip.

## Known gaps

1. **A downloaded exe unpacks into whatever folder it is in**, without asking, and overwrites files with
   the same names (`data`, `voices`, `LICENSE` and so on). winget and MSI installs use their own folder.
2. **Long Windows user names.** Engine venvs need about 150 characters below the install folder, so
   `%LOCALAPPDATA%\TTS-WebUI` leaves room only while user name plus package name is at most about 68.
3. **A space in the user name** puts a space in the install path. The pre-flight check warns instead of
   failing for this folder; no engine has been installed under such a path yet.
4. **Older installs are not moved.** The launcher names one it finds in `WinGet\Links` (where 3.0.0 put
   it) or in `~\TTS-WebUI`, with the `--root` command to use it.
5. **An MSI install that updated itself** still shows the MSI's version in Windows' "Installed apps".

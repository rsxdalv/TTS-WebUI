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

## Known gaps

1. **A winget exe falls behind the app files.** The in-app update changes the web pages and Python files
   in the install folder, never the exe winget installed (it says to run `winget upgrade`). Between
   releases the two can drift apart. Candidates: build the web pages and Python files into the exe, or
   have a winget install fetch the files that match its own version.
2. **Long Windows user names.** Engine venvs need about 150 characters below the install folder, so
   `%LOCALAPPDATA%\TTS-WebUI` leaves room only while user name plus package name is at most about 68.
3. **A space in the user name** puts a space in the install path. The pre-flight check warns instead of
   failing for this folder; no engine has been installed under such a path yet.
4. **Older installs are not moved.** The launcher names one it finds in `WinGet\Links` (where 3.0.0 put
   it) or in `~\TTS-WebUI`, with the `--root` command to use it.

# Issue triage: web UI (Gradio and React)

Checked 2026-12-09: epic/sfx (36e8dc3c, the Go rewrite) and release v1.5.2 (Python app). Code reading only; nothing was run.

| issue | verdict | effort | one line |
|---|---|---|---|
| #524 hide tabs of uninstalled extensions | close-fixed | - | Done in the Go rewrite; not released (v1.5.2 still has it) |
| #503 React-to-Gradio proxy auth | close-obsolete | - | The Go rewrite has no Gradio host and no login at all; v1.5.2 stays broken |
| #437 copy button / paste files | fix | S | Add paste-to-upload; copying audio to the clipboard is not portable in browsers |
| #546 recording in Gradio crashes (RVC) | needs-info | S | React views have a new recorder; Gradio's remains in v1.5.2 and the Gradio view |

## #524

- The menu lists installed engines first and puts the rest behind "More…" (`frontend/src/components/Header.tsx:158-206`). Extension pages appear only when installed (`frontend/src/ext-pages/menu.ts`).
- A missing engine's page says "<name> is not installed" with an Open settings button (`frontend/src/pages/engines/engine.tsx:336`). Old model page addresses redirect there (`frontend/src/functions/legacyModelPages.ts`).
- So uninstalled engines are still reachable, but cannot end in the endpoint error.

Draft reply:
> Fixed in the Go-core rewrite on main: installed engines are listed first, the others sit behind "More…", and opening one that is missing says it is not installed and offers to install it. This is not in v1.5.2; it ships with the next release.

## #503

- Main: Gradio's login is no longer checked, and Settings says so (`frontend/src/components/settings/ServerSettings.tsx:271-273`, `:308-314`). The ported file proxy still sends no auth, on purpose (`core/react_ui_backend/gradio_file_proxy.go:10`).
- v1.5.2: the file proxy's auth code is commented out (`react-ui/src/pages/api/gradio-file-proxy/[...path].tsx`), and `server.py:117` does not pass `GRADIO_AUTH` to React, although `react-ui/src/pages/api/gradio/[name].tsx:49` reads it.
- The need behind it is still open: with LAN access on, the app has no password. `documentation/core-rewrite/SECURITY-NOTES.md:58-60` already names an admin password for LAN mode. That would be new work (M), better as its own issue.

Draft reply:
> Closing: the next release no longer has the React-to-Gradio setup this was about. Note that it also has no login of any kind (Gradio's `auth` setting is not checked any more), so enable network access only on a network you trust, or put your own authenticating reverse proxy in front.

## #437

- Two requests: copy the generated audio instead of saving it, and paste files into an input.
- Neither exists: no `ClipboardItem` or `onPaste` in `frontend/src`. The drop area takes click and drag only (`frontend/src/components/audio/EnhancedAudioInput.tsx:46-63`). The player has a download button (`MemoizedWaveSurferPlayer.tsx:239`).
- Paste: handle the paste event in that one drop area and take `clipboardData.files`. Covers every React view that uses this input. Browser behaviour for files copied from a file manager is not verified here.
- Copy: browsers are only required to accept text, HTML and PNG on the clipboard, so a WAV copy that other apps can paste is not something a web page can rely on ([MDN](https://developer.mozilla.org/docs/Web/API/ClipboardItem/supports_static)).

Draft reply:
> Pasting a file into an audio input is a reasonable addition and I'm keeping this open for it. Copying the generated audio itself is limited by browsers: web pages can reliably put only text, HTML and PNG images on the clipboard, so the download button stays the way to get the file out.

## #546

- The report gives no error text, browser or version, and was not reproduced. A search of Gradio's issues found no matching bug about recording length (not exhaustive).
- Main: React views record with the app's own recorder, which converts to WAV in the browser (`frontend/src/components/audio/AudioRecorder.tsx`, used from `EnhancedAudioInput.tsx` and `frontend/src/zero-gradio/Renderer.tsx:183`). Long recordings with it are not tested here.
- The engine's own Gradio view, and all of v1.5.2, still use Gradio's recorder (`gradio==5.49.1`).
- The RVC React page's microphone input is #447, triaged separately.

Draft reply:
> Could you say what exactly crashes (the browser tab, or the server console, with the error text), which browser you use, and the app version? The next release records through its own microphone control instead of Gradio's in the React views, so it is worth retrying there. Until then, recording with another app and uploading the file avoids the problem.

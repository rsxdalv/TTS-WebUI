# Notices

Dialogs that open on their own in the app shell, one at a time: the first-start
security splash (kind `setup`) and update changelogs (kind `changelog`). The
notices' text and conditions live in the frontend; the server only remembers
which ones a person has finished with.

## State

`config.json["notices"]`, one entry per finished notice:

```json
{"notices": {"setup.security": {"state": "done", "at": "2026-12-01T10:00:00Z"}}}
```

- `dismissed`: never show again. `done`: the same, for a notice whose job was finished (a saved setup).
- "Later" is **not** stored: it is kept per browser tab (`sessionStorage`, key `tts-webui.notices.later`), so the notice is back in the next tab or visit.
- To see a notice again, delete its entry from `config.json` (or call `reopenNotice(id)` for a button).

## Go routes (`core/react_ui_backend/core_notices.go`, switch `core-notices`)

| Route | Body / answer |
|---|---|
| `GET /api/go-data/notices` | `{"notices": {"<id>": {"state": "dismissed"\|"done", "at": "<RFC3339>"}}}` (unknown states in the file are left out) |
| `PUT /api/go-data/notices/{id}` | `{"state": "dismissed"\|"done"}`; answers like GET. `LocalOnly`: a client on this computer, on either port. |

The id is `^[a-z0-9][a-z0-9._-]{0,63}$`. Other fields, other states and more than 256 stored notices are refused with 400.

## Frontend (`frontend/src/components/notices/`)

- `registry.ts`: `registerNotice(notice): () => void`, `reopenNotice(id)`, `useRegisteredNotices()`.
- `NoticeHost.tsx`: mounted once in `Template` (the app shell; extension pages are iframes below it and do not get one). Picks the next notice, shows it in a `Dialog`.
- `noticeApi.ts`: `getNotices()`, `putNotice(id, state)`.
- `noticeState.ts`: `pickNotice`, `closeActionOf`, the "later" storage (pure, tested in `noticeState.test.ts`).

```ts
registerNotice({
  id: "changelog.1.4.0",        // a version in the id brings it back with the next release
  kind: "changelog",             // "setup" | "changelog"
  priority: 10,                  // higher first; setup 100, changelog 10
  title: "What's new in 1.4.0",
  description: "optional line under the title",
  once: true,                    // stored as dismissed when first shown
  shouldShow: () => true,        // optional, synchronous
  render: ({ dismiss, later, done }) => <MyBody onClose={dismiss} />,
});
```

Rules of the host:

- A notice is skipped when it is stored (any state) or postponed in this tab, or when `shouldShow()` is false. The highest `priority` goes first (ties by id); when it closes, the next one opens.
- Actions given to `render`: `dismiss()` stores `dismissed`, `done()` stores `done`, `later()` hides it for this tab. Each closes the dialog.
- The X and Escape: the notice's default. `later` for a notice without `once`, `dismiss` for a `once` notice (which is already stored on first show, so closing it changes nothing).
- `reopenNotice(id)` shows it now whatever is stored (also before the host has mounted). The X then only closes; its own buttons store as usual.
- If the stored state cannot be loaded, every notice counts as not yet seen. A failed PUT is logged and the notice stays hidden for the page.
- Register at module load, from a module that is imported by the app shell's page code (the registry is global; the host picks up later registrations).

## Changelog notices

What is new in a release is shown once, in the shell, after an update (`frontend/src/components/notices/changelog/`).

- **Version.** The running version is `version` in `frontend/package.json`, built into the page (the page and the app are one build, so it names what runs). There is no Go route for it. A version without an entry in `CHANGELOG` announces nothing, so a dev build with an odd version stays quiet.
- **Entries.** `entries.ts` lists them newest first: `{ version, date, title, items: [{ kind: "security" | "new" | "changed" | "fixed", text }] }`. The body groups the items by kind, Security first and always open.
- **On a release:** bump `version` in `frontend/package.json` and put its entry on top of `CHANGELOG`. Nothing else: the notice for the running version is registered as `changelog.<version>` (kind `changelog`, priority 10, `once`). It is stored as dismissed the moment it first opens, so it is shown exactly once; "Got it" and the X are the same. Older entries appear under an "Older changes" fold, and only when there are any; they are never announced on their own, so a long-unseen install gets one dialog, not a queue.
- **First start.** When the setup splash is registered and not finished, the changelog of that version is stored as dismissed without being shown: the splash goes first and the release notes are for people who update. The module waits for `noticesSettled()` (registry.ts) before it looks, because the splash registers only after its own fetch. **A notice that registers after an answer must pass that work to `holdNotices(promise)`** (the promise that ends after `registerNotice`), or the changelog may not see it.
- **A stored state that cannot be read** shows nothing.
- **See it again:** `reopenNotice("changelog.<version>")` (it stays registered after it was seen), or delete its entry from `config.json["notices"]`.

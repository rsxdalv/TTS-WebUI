# The About library: one About page per model family

Prototype, 2026-12-03, with Bark. Code: `frontend/src/about/` (`schema.ts`, `library.ts`), `frontend/src/data/families.ts`,
`frontend/src/pages/about.tsx`. The library: `frontend/public/about-library/<family>.json`.

## The idea

An About page belongs to a **model family**, not to one way of running it. Bark in a Python extension, Bark on audio.cpp and Bark on ONNX
are one family (`bark`), so the menu entry of each links to the same page, `/about/bark`, and that page is the one file `bark.json`.
Nothing about it needs an extension, which is why the native platforms (no extension) get it too.

- **Family** (`data/families.ts`): `{ id, title, variants, about?, library? }`. `library: true` says the page is in the library. The Python
  extension joins by `variants[].pkg`; a native build joins by its `group` (the platform sends the family's id, as for Pocket TTS).
  Both end in `auxOf` / `aboutOfGroup` in `functions/merged.ts`, which give an entry its "About X" link when the family has `about` or `library`.
- **The file** (`about/schema.ts`): `{ version: 1, family, tagline, summary, facts[], links[{kind,label,href,note}], caution? }`. Text only, drawn as
  text; every link is https (no user:password); kinds `demo code weights library paper article voices`; short limits on every text; unknown keys
  are ignored (a newer file opens in an older app). One bad link refuses the whole file: half a page from a library is a wrong page.
  A file must name its own family (`"family": "bark"` in `bark.json`), so a mixed-up file is refused.
- **A demo in the page** (`embed?: { label, src }`, `about/SpaceDemo.tsx`): a Hugging Face Space shown in a sandboxed frame under "Try it".
  The frame is made only when the user presses "Load demo here", so opening a page asks Hugging Face for nothing; the card says that what
  is typed or uploaded goes there. `src` must be `https://<space>.hf.space/…`. The app lists only Spaces of the model's own authors, and one
  goes in after it was seen to load in the app (response headers alone do not prove it). Which Spaces allow framing: `../archive/core-rewrite/sfx-research/spaces/`.
- **The fetch** (`about/library.ts`): `GET <base><family>.json`, no credentials, no referrer, 256 KiB at most, checked, kept for the session when good
  and asked again after a bad answer. The family name is a-z, 0-9 and "-" only, so no address is built from anything else. It never throws.
- **The page** (`pages/about.tsx`): a bundled `about` (the old way, the Kokoro, Pocket TTS and Chatterbox pages in `families.ts`) shows at once; a family
  with `library: true` asks the library and shows that when it arrives. A library that fails keeps the bundled page, or says why there is none
  ("could not be loaded: the library answered 503").

## Where the library lives

Today it ships with the app: `frontend/public/about-library/`, which the Go server serves like the rest of `public/`, and Vite in development. The base
address is a setting, `localStorage["about.library"]` (an https address or a path, ending in "/"; default `/about-library/`). So moving the library to a
server (the pages can carry samples and grow to megabytes) is a change of that one value, and the checks above apply to a file from anywhere. Two things
to decide then: the address to ship as the default, and that a remote library means the app asks that server for a file whenever someone opens an About
page (it sends the family name and the computer's address, nothing else).

## Adding a page

Write `<family>.json`, give the family a row in `data/families.ts` (`LIBRARY_FAMILIES`: id, title, group, Python packages, and any other
native group that shows the same page), and check it from `frontend/` with `npx vite-node scripts/check-about.mjs <family>` (the app's
schema, then every link). What a page says, and the native-only families still without one: [ABOUT-PAGES-PLAN.md](../archive/core-rewrite/ABOUT-PAGES-PLAN.md).
The models of the Python catalog all have a page (2026-12-03).

## Not done

- **A third party's own About** (an extension that carries its `about.json` for a model the library does not know): the same file and the same checks
  would do; what is missing is where the extension keeps it and how the host serves it (an extension has no static files route today).
- **Samples** (audio on the page): a new `samples` list in the file, with files next to it. Version 1 has none.
- **Every family's page is in the library now.** Kokoro, Chatterbox and Pocket TTS were moved out of `families.ts` (2026-12-03): their pages are
  `kokoro.json`, `chatterbox.json` and `pocket-tts.json`, so they have no offline fallback beyond the library itself. Their links were read from the model
  cards, READMEs and Kyutai's pages on 2026-11-29 (the date the comments in `families.ts` used to carry). `Family.about` stays for a page written in the app.
- Bark's file does not list PromptEcho (the old "More Voices" link): `ttswebui.com/promptecho/` answers 404 today.

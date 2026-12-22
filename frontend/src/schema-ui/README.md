# schema-ui: the renderer for schema pages (lane A)

A page is JSON that an extension publishes. This folder draws it with the app's own components, so a page gets the
look, the history, the "send to" menu and the generation controls of a built-in page without code of its own.

The **contract** (the page format, the tag vocabulary, the expression language, every check) is the
`@tts-webui/ui-json` package in `frontend/packages/ui-json`; read its README first. This folder implements it:

| File | What |
|---|---|
| `contract.ts` | the one place the renderer imports the package from |
| `host.ts` | what the host decides: the `host:` capability list, where `ext:` calls go (`ExtEndpoint`), `PageOptions` |
| `eval.ts` | `ev` (expression) and `tpl` (`{{ }}` text), cached, never throwing |
| `runtime.tsx` | state (localStorage), history, `makeActions` (ext calls, host capabilities, `then` chains, data) |
| `NodeRenderer.tsx` | the tags of `VOCABULARY` drawn with the app's components |
| `SchemaView.tsx` | checks a page with `checkPageJson`, then draws it; a page that fails is not drawn at all |
| `bundled.ts`, `SchemaPage.tsx` | the pages that ship with the app, at `/react/schema/<id>` |

## Try it

- `/react/schema/chatterbox` is the built-in Chatterbox page as a schema page. It shares the built-in page's settings
  (`chatterboxParams.v3`) and history, so the two stay in step. Generate calls the same engine route.
- `/react/schema/demo` shows what Chatterbox does not: `Match`, `Show`, `For`, `Tabs`, `Accordion`, `Markdown`, `Data`
  from an endpoint, and actions that change the state.

The pages are `.tsx` in `pages/`, compiled to the `.json` next to them (run from `frontend/`; commit both):

```
node packages/ui-json/bin/ui-json.mjs src/schema-ui/pages/chatterbox.tsx src/schema-ui/pages/demo.tsx --trust trusted
```

## What the host decides

**Capabilities** (`HOST_CAPABILITIES` in `host.ts`). A page that lists another `host:` name does not pass the check.
Only four exist, all local: `history.add` (adds `args.item`, else what the call before it in the `then` chain returned,
its `history` field if it has one), `history.clear`, `state.patch` (each arg is a declared field and an expression for
its new value) and `state.reset`. They touch only the page's own state and history.

**`ext:<fn>`** goes where the host maps it (`PageOptions.resolveExt`); a page names a function, never a URL, and can
call only the functions in its `calls.ext`. Without `args` the call sends the whole state (minus the endpoint's `omit`).
The answer may be an envelope `{ state?, output?, history? }`: `state` patches declared fields, `output` sets the page's
`output` field, `history` is what `host:history.add` adds. The app's own engines answer with the history item itself;
mark them `legacy` and the answer is treated as `{ history: <answer> }` (and null fields are not sent).

**`<HyperParameters>`** (iterations, Generate, Stop) calls `ext:generate` and adds the result to the history; the
compiler lists `generate` in the page's `calls.ext` for it.

**`<Data>`** loads `ext:` sources when the page opens and when a field in `deps` changes (the deps are sent as the body).
A `host:` data source has no provider yet and reports an error.

**Persistence** is the host's: state lives in localStorage under `schema.<page id>`, or under `PageOptions.persist`.

## Run-time safety

Besides the check on load: text is never HTML; `Markdown` drops raw HTML and every link or image that is not on this
origin (`isSafeUrl`); `Image` checks its `src` again after the template; `className` is applied as written (the
compiler refused `url(` and, for untrusted pages, `fixed` and `z-*`); calls and capabilities are checked against
the page's own `calls` at run time too; state paths cannot reach prototypes.

## The seam for the sandboxed logic (lane B)

`PageOptions.createLogic(page)` may return a `LogicHost` (`host.ts`): `values()` (what `$logic.<name>` reads, same object until
a value changes), `subscribe`, `call(fn, body)` and `dispose()`. The renderer starts one when a page opens and disposes it
when it closes. `logic:<fn>` runs like `ext:<fn>`: the page must list the function, `args` are evaluated against the
state, data and `$logic` values, an envelope answer (`{ state?, output?, history? }`) is applied, and the answer goes down a
`then` chain. What runs behind `call` (an iframe with an opaque origin and no network, a worker, the message protocol) is
the host's to build and sits outside this folder.

## Not drawn the way the contract says, or not at all yet

- A bundled page runs `logic:` calls in the lane B sandbox when `pages/<id>.logic.js` exists (`bundled.ts`, `src/sandbox/`, `logic-demo` is the example). A host that gives no `createLogic` has `logic:` calls fail with a message and `$logic` empty.
- `$logic` values are the logic's own state. Strings and numbers do not mix with `+` in an expression: use `str()` (the compiler does not see types).
- `disabled` is honoured by Slider, NumberInput, TextInput, Radio, Toggle and Button; the host's TextArea, Select and
  SeedInput have no disabled state.
- `FileInput` is the host's audio file input; `accept` is not used.
- Icons are lucide names in kebab-case; the host draws the ones in `ICONS` in `NodeRenderer.tsx` and nothing for another name.
  `Select` options take an `icon` in the page format but the host's Select shows no icons.

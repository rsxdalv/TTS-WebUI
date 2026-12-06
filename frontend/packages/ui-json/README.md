# @tts-webui/ui-json

Page files for extensions: JSX in, a checked JSON page out. The renderer (in the app) draws that JSON with the host's own components. This package is the contract between the two: the format, the expression language, and every check a page must pass.

Why data and not code: an engine extension already runs Python on the machine, but a UI-only extension from a marketplace should not run anything. A page is JSON; installing one grants only the host capabilities it lists in `calls.host`.

## Writing a page

```tsx
/** @jsxImportSource @tts-webui/ui-json */
import { EnginePage, Slider, Show, Button } from "@tts-webui/ui-json/components";

export default (
  <EnginePage id="demo" title="Demo" history="demo" output="audio"
              state={{ temperature: 0.8, advanced: false, audio: null }}>
    <Slider bind="temperature" label="Temperature {{temperature}}" min={0} max={1} step={0.01} />
    <Show when="advanced"><p>Only when advanced.</p></Show>
    <Button onClick={{ call: "ext:generate", then: [{ call: "host:history.add" }] }}>Generate</Button>
  </EnginePage>
);
```

```
node frontend/packages/ui-json/bin/ui-json.mjs page.tsx           # writes page.json next to it
node frontend/packages/ui-json/bin/ui-json.mjs page.tsx --check   # checks only
```

The page file runs once, at build time, so `.map()` and constants build repetitive parts (see `examples/tortoise.tsx`). TypeScript checks prop names and types in the editor.

## The page (schema 1)

```
Page = { schema: 1, id, title, state, history?, output?, data, calls, root }
  state    declared fields with initial values: the only bare names expressions may use
  history  the history list the page's generations go to
  output   the state field <AudioOutput> shows when it has no value of its own
  data     { <id>: { source: "ext:fn" | "host:cap", deps?: [stateField] } }, read as $data.<id>
  calls    { ext: [...], host: [...], logic: [...] } everything the page can call (host ones are the install prompt).
           <HyperParameters> draws the host's Generate button, which calls ext:generate: the compiler adds "generate" to calls.ext whenever the tag is on the page.
  root     Node = { type, props?, children?: (Node | string)[] }
```

The vocabulary (every type, its props, which props are expressions, actions, templates...) is `VOCABULARY` in `src/schema.ts`; that table is what the compiler enforces and what the renderer has to implement. Groups: layout tags (`div`, `span`, `p`, `h1`-`h4`, `section`, `ul`, `ol`, `li`, `label`, `hr`, `br`, `small`, `strong`, `em`, `code`, `pre`), control flow (`Show`, `For`, `Match`/`Case`/`Default`), data (`Data`, hoisted out of the tree), inputs (`Slider`, `NumberInput`, `TextInput`, `TextArea`, `Select`, `Radio`, `Toggle`, `SeedInput`, `FileInput`, `Button`), display (`Text`, `Markdown`, `Image`, `AudioOutput`, `History`, `HyperParameters`), containers (`Card`, `Group`, `Accordion`, `Tabs`/`Tab`, `Separator`).

Display props worth knowing: `Slider` takes `orientation` (`horizontal` default, or `vertical`) and `decimals` (whole number 0-6: the digits on the value and the end labels; the default comes from `step`). `Button` and `Toggle` take `icon`, and each option object in `options` may too: a lucide icon name in kebab-case (`cpu`, `server-off`, `brain-cog`). The compiler checks only the shape (`/^[a-z0-9-]{1,32}$/`); the host owns the list of names it draws and shows nothing for an unknown one. `Button` also takes `title`, a template used as the tooltip, and its children are optional, so an icon-only button is `<Button icon="x" title="Close" onClick="..." />`. `Card` takes `description`, a template drawn under the title.

## Expressions (`src/expr.ts`)

Used in `when`, `each`, `value`, `disabled`, `options`, action `args`, and `{{ holes }}` in text. No `eval`, no assignment, no calls except the `FUNCTIONS` allowlist.

- Names: a bare name is a state field or loop variable; `$state.x` the same, spelled out; `$data.id` a `<Data>` source; `$logic.name` the sandboxed logic's value.
- Access: `a.b`, `a['b']`, `a[0]`, own properties only (`constructor`, `__proto__`, `toString` are null).
- Operators: `! -`, `* / %`, `+ -`, `< <= > >=`, `== !=` (strict), `&& || ??`, `c ? a : b`, list literals.
- A missing value is null; `+` joins two numbers or two strings, anything else is null; comparing different types is false; a bad arithmetic result is null. An expression never throws once it parses.
- Limits: 1000 characters, depth 40, 400 nodes.

The renderer imports `parseExpr`, `evaluate`, `parseTemplate` and `renderTemplate` from here rather than writing its own.

## What the renderer must do

1. **Re-check every page it loads** with `checkPageJson(json, { hostCapabilities: [...] })`. The JSON may not have come through this compiler; the check is the same code and cheap. Draw nothing from a page that fails.
2. **Enforce at run time what the compiler can only check statically:** a value that ends up in an `Image` `src` must pass `isSafeUrl`; option lists, `Text` and templates are text, never HTML (draw `Markdown` with a sanitizer that drops raw HTML, links off-origin, images); `className` is applied as given (the compiler already refused `url(` and, for untrusted pages, `fixed` and `z-*`).
3. **Calls** (not defined here; the renderer owns the semantics, this is the intent): `ext:<fn>` POSTs to the extension's backend, `host:<cap>` runs a host capability if the user allowed it, `logic:<fn>` goes to the sandboxed logic. With `args`, only those expressions' values are sent; without, the whole state. A response may carry a state patch, an output value and a history item. `then` runs after success, in order.
4. **Page chrome is the host's:** persistence of the state, reset, the history list (`history`), "send to" targets, hyperparameters, seed and `useParameters` handling. A page declares them; it does not write them.
5. **Unknown future types or props** in a newer schema: a schema bump means the host refuses the page (`schema` is checked first), never half-draws it.

## Checks the compiler makes

Vocabulary and prop kinds; required props; expressions and templates parse and use only declared names and allowlisted functions; `bind` names a declared field whose initial value fits the input (a `Slider` on a string is an error); loop variables stay in their loop; `<Data>` ids are unique and not inside `<For>`; calls are `ext:`/`host:`/`logic:` (host ones checked against the capability list when the host passes one); no functions or non-JSON in props; URLs stay on this origin; classes cannot load anything or pin themselves over the host UI (untrusted pages); 5000 nodes, depth 50, 256 KiB.

## Not done (open)

- The renderer (another session) and the list of host capabilities; `host:history.add` and the `audiocpp.*` names in the examples are placeholders.
- The sandbox that runs `logic:` code (lane B): this package only checks that `logic:` calls and `$logic.x` are well formed.
- Tailwind for untrusted pages: classes the host's CSS never generated do nothing. Options are shipping a per-page stylesheet through the same checks, or compiling classes at run time; neither is decided.
- Module extensions (lane C) and iframes (lane D) are not in here.

Tests: `npx vitest run packages/ui-json` from `frontend/`.

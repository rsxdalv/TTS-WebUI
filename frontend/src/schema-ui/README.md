# schema-ui: pages as data (lane A)

A page is JSON. The renderer draws it with the app's own components, so a page gets the same look, the history, the
"send to" menu and the generation controls as a built-in page, without any code of its own.

Try it: `/react/schema/chatterbox` is the built-in Chatterbox page rebuilt as JSON (it shares the built-in page's
settings and history, so the two stay in step), and `/react/schema/demo` shows the dynamic parts. Pages that ship with
the app are `pages/*.json`; an extension's own pages come from its server later (not built yet).

```json
{ "schema": 1, "page": { "type": "EnginePage", "props": { ... }, "children": [ ...nodes ] } }
```

A node is `{ "type", "props"?, "children"? }`; a string is text. Unknown tags draw a placeholder and the rest of the page
still draws; a component that throws is caught on its own.

## Values: templates and expressions

- A string with `{expression}` holes is filled in: `"Voice {v.label}"`, `"label": "{n} items"`. A string that is exactly one
  hole keeps its type (`"{temperature}"` is a number).
- The props `when`, `each`, `on`, `disabled`, `hidden` and `options` are one whole expression, written without braces:
  `"when": "advanced && mode != 'simple'"`.
- Names are the page's state keys (`mode`), `$state.mode`, `$data.<id>`, `$run.<ext>.pending|error`, and loop variables.
- The language is in `expr.ts` (its header lists it all): literals, `. []`, `! - * / % + < <= > >= in == != && || ?? ?:`, and
  a fixed list of functions (`len includes startsWith endsWith lower upper has keys join str num round floor ceil abs min max`).
  It never uses `eval`; a malformed expression is undefined and logged once.

## Tags

| Tag | Props | |
|---|---|---|
| `EnginePage` | `id`, `title`, `defaults`, `persist`, `history`, `selfSendTo`, `ext`, `resetBlank` | the root: state (localStorage), history, endpoints |
| html: `div span p h1-h4 small strong em code ul ol li hr br section header footer pre` | `className`, `title`, `id` | layout and text |
| `Card` | `title`, `description`, `className`, `contentClassName` | |
| `Show` / `Else` | `when` | children before `Else` when true, after it when not |
| `For` | `each`, `as` (default `item`) | children once per item; `$index` too |
| `Match` / `Case` / `Default` | `on` / `is` | the first `Case` whose `is` equals `on` |
| `Data` | `id`, `ext`, `deps` (expressions) | loads `ext.<name>` into `$data.<id>` on open and when a dependency changes |
| `Slider` | `bind`, `label`, `min`, `max`, `step`, `decimals`, `orientation`, `className`, `disabled` | |
| `TextArea` | `bind`, `label`, `rows`, `placeholder` | |
| `Radio`, `Select` | `bind`, `label`, `options`, (`inline`, `variant`) | options: strings, `{label,value,icon,disabled}`, a `{value: label}` map, or `<Option value label>` children (also from a `<For>`) |
| `Toggle` | `bind`, `label`, `icon` | |
| `Seed` | | the host's seed field; uses the keys `seed` and `use_random_seed` |
| `AudioInput` | `bind`, `label` | stores a file reference |
| `Button` | `label`, `icon`, `title`, `variant`, `size`, `disabled`, `onClick` | |
| `Icon` | `name` | a small fixed set, see `ICONS` in `tags.tsx` |
| `AudioOutput`, `History`, `HyperParameters` | | the host's page chrome: last result, history list with its menu, iterations and Generate. They use the page's history and its `ext.generate` |

`bind` is a state path (`"temperature"`, `"opts.on"`, `"items.1.v"`).

## Actions and endpoints

`onClick` is a string (`"ext:generate"`) or `{ "do": ..., "then": [...] }`:

- `ext:<name>` calls the endpoint the page declares under `props.ext.<name>`;
- `state:reset` restores `defaults` (keys in `resetBlank` become `""`);
- `state:set` with `path` and `value` (a template); `state:merge` with an object `value`;
- anything else is ignored with a console warning. A failing step stops its `then` chain; the failure is in `$run.<name>.error`.

An endpoint is `{ "url", "method"?, "body"?, "omit"?, "result"? }`. `url` and an object `body` are templates; `body: "state"`
sends the whole state minus `omit`. `result` is `"history"` (the answer goes first in the history and AudioOutput shows it),
`"data:<id>"`, or `"none"`. A page can only call the endpoints it declares, so a button never names a URL itself.

## What is not here yet

The JSX-to-JSON build, the permission and untrusted-page rules, the sandboxed logic lane (B) and extension-served pages
are other lanes. This renderer is the part they all feed. `registerTag` in `registry.ts` is how the host, or later a
trusted add-on, adds a tag.

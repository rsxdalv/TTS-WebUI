# Extensions lane B: the sandboxed logic runtime

Written 2026-11-30 on `feat/ext-sandbox-b` (worktree `../tts-webui-golang-extb`, from `epic/flat-ui` b3bf6363). Board: LAB-85.
Code: `frontend/src/sandbox/`. Lane A (the schema pages) is built elsewhere; this is the half of lane B that does not need it.

## What it is

An extension's page (lane A) is data. Where a page needs real logic (a dynamic menu, a preset that computes values, a
function that asks the backend for options), the extension ships a piece of JavaScript. This runtime runs that code
where it can reach nothing of the app. A page then calls its functions and shows its state. Nothing draws in the
sandbox: it holds state and functions and sends data, so the page keeps the host's own look.

```
host (this page)
  |  createSandbox({ code, permissions, capabilities, spawn: iframeSpawner() })
  |
  +-- <iframe sandbox="allow-scripts" srcdoc=... CSP>      opaque origin, no network
        |  relay.js (our code; holds no extension code)
        +-- Worker (blob)  = worker-prelude.js + the extension's code   no DOM, no window, no navigation
              ^
              |  one MessagePort, JSON only, version 1
              v
        host (every message from the guest is validated)
```

## The extension's side

```js
tts.define({
  state: { presets: [] },                       // the page sees it as $logic
  fns: {
    async load(args, ctx) {
      const list = await ctx.cap("audiocpp.models", {});   // a capability; refused unless the manifest lists it
      ctx.setState({ presets: list });
    },
    apply({ name }, ctx) {                                  // ctx.host is the page state, ctx.state its own
      return { temperature: ctx.host.temperature * 0.5 };   // the answer goes back to the page
    },
  },
});
```

`ctx`: `state`, `host` (read only copies), `setState(patch)`, `cap(name, args)`, `log(...)`. `console.*` goes to the host's `onLog`.

## The host's side

`createSandbox(opts)` resolves when the logic says `ready`. It gives `call(fn, args)`, `setHostState(state)`, `state`,
`fns`, `status`, `terminate()`. `onState`, `onLog` and `onDead` are the events. A capability is `permissions` (the names the
manifest lists and the user approved) plus `capabilities` (what each does); a name in only one of them is refused.

## What holds, and how it was checked

`frontend/src/sandbox/harness/index.html` (dev server: `/src/sandbox/harness/index.html`) runs 32 checks in a real browser
(Chromium, 2026-11-30, all pass). The attacks run as the extension's own code.

| Attack | Result |
|---|---|
| fetch (cors and no-cors), XHR, WebSocket | blocked; the worker hears the CSP report: `connect-src` |
| importScripts, dynamic `import()`, eval, `new Function` | blocked: `script-src` |
| indexedDB; `document`, `parent`, `localStorage` | opaque origin / not in a worker |
| talk to the host as the relay or as the host (`ready`, `hello`, `state` on the worker's own channel) | ignored, nothing changes |
| a frame with no `sandbox`, or with `allow-same-origin` | the host refuses to boot (the frame says its origin is not `null`) |
| `while (true) {}` | the call times out, the sandbox is killed, the host page keeps ticking |
| a huge answer, a message flood, a state that grows | killed by the limits |
| syntax error, no `tts.define` | `createSandbox` rejects |

A control run takes the CSP out of the srcdoc: `fetch("data:...")`, eval and `new Function` then work, so the blocked
results above are the CSP's doing. (The control uses a `data:` fetch because Chromium also refuses requests from an
opaque origin to loopback addresses (private network access) with or without the CSP; that is a second layer, not one
to rely on.)

The unit tests (`host.test.ts`, node) cover the host's checks with a played guest: JSON sanitizing (`__proto__`, depth,
size, non-plain objects), message validation, capability permissions, timeouts, floods, state limits.

## Decisions

- **The code runs in a Worker, not in the iframe's own thread.** A script on the frame's thread can set `location`, which
  sends anything it holds to any URL (CSP has no `navigate-to`). A Worker has no window.
- **The CSP carries the guarantee, not the Worker or the sandbox flag alone.** `default-src 'none'`; the Worker is made from a
  blob by the CSP'd document and inherits it. No `'unsafe-eval'`.
- **Never `allow-same-origin`** (SECURITY-NOTES: with `allow-scripts` it removes its own sandbox). The host checks the
  frame's origin is `null` before it sends the code.
- **JSON only, validated by the host.** Structured clone allows more (Maps, Blobs, getters run on the sender); the host
  rebuilds every value as plain data and refuses `__proto__`.
- **A runaway function cannot be stopped alone**, so a call timeout kills the whole sandbox. The page makes a new one.
- **The one thing the code can say through the relay is `fatal`**, which ends its own sandbox.

## Plugged into lane A (same day)

Lane A's seam is `LogicHost` (`schema-ui/host.ts`: `values`, `subscribe`, `call`, `dispose`). `sandbox/logicHost.ts` implements it on the sandbox:

- The sandbox starts when the page opens, so the first call does not wait for the iframe. `values()` is `{}` until it is up, then the
  logic's state: one object until the code calls `ctx.setState`, then a new one, and the page redraws.
- `call(fn, body)` tells the logic `body` as `ctx.host` and runs `fn` with `body` as its argument. (The renderer sends the call's
  evaluated `args`, or the whole state when there are none; it has no other way to say the page state. If a page needs
  `ctx.host` to be the whole state while `args` are narrow, the seam needs a `setState(state)` method.)
- A sandbox that died (timeout, limit, crash) is started again by the next call, with a fresh logic state, up to 3 times; then calls fail
  with the reason. The page error line shows it (`spin did not answer within 5000 ms`).
- `dispose()` ends the sandbox, also one that is still starting.

**Where the code comes from** is the host's decision, not the page file's: a page only lists the functions it calls (`calls.logic`);
the host warns if the code lacks one. A bundled page's code is `pages/<id>.logic.js` next to its JSON (`schema-ui/bundled.ts`, eager
`?raw` glob). An extension-served page will name its file in its manifest, with the permissions the user approved. The page JSON has
no field for code on purpose: the contract (ui-json) stays data, and a marketplace file that carries code is a separate decision.

**Capability `ext.call`** (`sandbox/capabilities.ts`): the sandbox has no network, so this is how its code gets data from the extension's
backend. `ctx.cap("ext.call", { fn, body })` calls one of the page's own `ext:` functions, at the endpoint the host maps it to
(`resolveExt`), and answers with the JSON. Only names in `calls.ext`; no URL can be named. It is granted when the page lists any ext call.
The answer is not applied as an envelope: the function returns it if the page should.

Checked in a browser on `/react/schema/logic-demo` (Chromium, dev server of the worktree): "Suggest settings" computes and the page shows
the note and `$logic.calls`; "Read privileges through the logic" gets the keys of `/api/go-data/privileges` through `ext.call`; "Hang the
logic" (`for (;;) {}`) shows the timeout error after 5 s, the frame is removed, the host page keeps running (112 ticks of a 50 ms timer in
5.6 s), and the next call starts a new sandbox with a fresh `$logic`.

## Added for the audio.cpp page (EXT-PAGES.md)

- **`init`**: `tts.define({ state, init(ctx) { ... }, fns })`. Runs once after `ready` is sent (the host is not kept waiting for it), with the same `ctx`; what it sets with
  `ctx.setState` is `$logic`. A failure is logged as `init failed: ...` and the logic still answers. This is how a page's menus come from its backend when it opens.
- **The call watchdog does not run while the guest waits for the host.** A call that does not answer within `callTimeoutMs` still kills the sandbox (a loop cannot be
  stopped), *unless* a capability call of the guest is pending: the timer looks again. The capability has its own limit. A function that goes quiet after the capability
  answers is killed as before (`host.test.ts`). Without this a speech clip that takes longer than 5 s killed its own page.
- **`capTimeoutMs` is 5 minutes for a page's logic** (`createLogicHost`; the sandbox default stays 30 s): a model loads, a clip is made.
- **`ext.call` passes the host's error text** (`{"error": "..."}`), so the code can tell a cancel from a failure.
- **The guest runtime has node tests** (`prelude.test.ts`: the prelude plus an extension's code on a stand-in `self`, the host played by the test over a real
  MessageChannel). The browser harness is still where isolation is checked.

## Not done

- ~~Pages an extension serves~~ done the same day: EXT-PAGES.md (record with permissions, Go checks, the installer prompt).
- More capabilities (`host:` calls to audio.cpp, the model list, outputs); `ext.call` is the only one.
- `ctx.host` as the whole page state (see above).
- A TypeScript source for logic with types for `tts` and `ctx` (the compiler session's call; today a `.logic.js` file, no build step).
- The server should also refuse `Origin: null` on state-changing routes (not needed for this lane: the code has no network).
- Resource limits the browser gives no handle for: memory, CPU while not in a call.

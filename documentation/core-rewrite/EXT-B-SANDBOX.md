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

## Not done (waiting for lane A)

- The page side: a `$logic` namespace (the logic's state), `logic:<fn>` actions (call, then patch the page state with the
  answer) and the lifecycle (start the sandbox with the page, `setHostState` on every state change, restart after
  `onDead`). The runtime offers `onState`, `call`, `setHostState`; nothing calls them yet.
- Delivery of the code: the extension's manifest says where its logic file is and which permissions it wants.
- The capabilities themselves (`host:` calls to audio.cpp, the model list, outputs). `capabilities` is just a map today.
- The server should also refuse `Origin: null` on state-changing routes (not needed for this lane, since the code has no
  network, but D's iframes will).
- Resource limits the browser gives no handle for: memory, CPU while not in a call.

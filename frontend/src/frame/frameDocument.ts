import { PROTOCOL_VERSION } from "./protocol";

/** The CSS variables a frame gets from the host (shadcn tokens). They are the only styling a frame inherits. */
export const THEME_VARS = [
  "--background", "--foreground", "--card", "--card-foreground", "--popover", "--popover-foreground",
  "--primary", "--primary-foreground", "--secondary", "--secondary-foreground", "--muted", "--muted-foreground",
  "--accent", "--accent-foreground", "--destructive", "--destructive-foreground", "--border", "--input", "--ring",
  "--radius",
] as const;

export type FrameTheme = { mode: "light" | "dark"; vars: Record<string, string> };

/** The host's current theme, read from the page. */
export function readHostTheme(): FrameTheme {
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const vars: Record<string, string> = {};
  for (const v of THEME_VARS) {
    const value = cs.getPropertyValue(v).trim();
    if (value) vars[v] = value;
  }
  return { mode: root.classList.contains("dark") ? "dark" : "light", vars };
}

/**
 * What the frame may do, as a policy of its own document. No network at all (connect-src, and no src for scripts,
 * frames or fonts), so a script in it can compute and draw but not send anything anywhere; it reaches its engine
 * only through the bridge, where the host checks the path. Data: and blob: media let it show and play what it made.
 */
export const FRAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

/** The most HTML a frame may bring. */
export const MAX_FRAME_HTML = 5 * 1024 * 1024;

const cssEscapeValue = (v: string) => v.replace(/[<>{};\\]/g, "");

/**
 * The frame's side of the protocol, as a script. It finds the host's port, resolves `tts.ready`, and offers
 * `tts.call` and its wrappers. It runs in the frame's own document, so a frame's page could replace it; that gives
 * it nothing the port does not already give it.
 */
export const FRAME_SDK = `(function () {
  var V = ${PROTOCOL_VERSION};
  var port = null, nextId = 1, pending = {}, queue = [], sized = false;
  var resolveReady;
  var ready = new Promise(function (r) { resolveReady = r; });

  function applyTheme(t) {
    if (!t) return;
    var root = document.documentElement;
    for (var k in t.vars) if (Object.prototype.hasOwnProperty.call(t.vars, k)) root.style.setProperty(k, t.vars[k]);
    root.style.colorScheme = t.mode;
    root.classList.toggle('dark', t.mode === 'dark');
    tts.theme = t;
  }
  function onPort(e) {
    var d = e.data;
    if (!d) return;
    if (d.event === 'theme') return applyTheme(d.theme);
    if (d.id === undefined || !pending[d.id]) return;
    var p = pending[d.id];
    delete pending[d.id];
    if (d.ok) p.resolve(d.result); else p.reject(new Error(d.error));
  }
  function call(method, params) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      var msg = { id: id, method: method, params: params || {} };
      if (port) port.postMessage(msg); else queue.push(msg);
    });
  }
  function reportSize() {
    var h = Math.ceil(Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0));
    if (h !== sized) { sized = h; call('ui.resize', { height: h }).catch(function () {}); }
  }
  var tts = window.tts = {
    version: V,
    theme: null,
    ready: ready,
    call: call,
    resize: function (height) { return call('ui.resize', { height: height }); },
    toast: function (description, opts) { return call('ui.toast', Object.assign({ description: description }, opts || {})); },
    playAudio: function (url) { return call('audio.play', { url: url }); },
    go: function (path) { return call('nav.go', { path: path }); },
    // body: a string, or json: any value (sent as application/json)
    fetch: function (path, o) {
      o = o || {};
      var p = { path: path, method: o.method, headers: o.headers, responseType: o.responseType || 'json' };
      if (o.json !== undefined) { p.body = JSON.stringify(o.json); p.headers = Object.assign({ 'content-type': 'application/json' }, o.headers); if (!p.method) p.method = 'POST'; }
      else if (o.body !== undefined) p.body = o.body;
      return call('engine.fetch', p);
    },
    storage: {
      get: function (key) { return call('storage.get', { key: key }); },
      set: function (key, value) { return call('storage.set', { key: key, value: value }); }
    }
  };

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (port || e.source !== window.parent || !d || d.tts !== 'port' || d.v !== V || !e.ports || !e.ports[0]) return;
    port = e.ports[0];
    port.onmessage = onPort;
    applyTheme(d.theme);
    queue.splice(0).forEach(function (m) { port.postMessage(m); });
    resolveReady(d.theme);
    if (typeof ResizeObserver === 'function') new ResizeObserver(reportSize).observe(document.documentElement);
    reportSize();
  });
  // The host may not be listening yet when this document loads, so ask until it answers.
  var tries = 0;
  (function hello() {
    if (port || tries++ > 50) return;
    window.parent.postMessage({ tts: 'hello', v: V }, '*');
    setTimeout(hello, 100);
  })();
})();`;

/** The base style: the host's tokens, a transparent page, no margin, so the frame sits in the host's page like a part of it. */
const baseStyle = (theme: FrameTheme) => {
  const vars = Object.entries(theme.vars)
    .map(([k, v]) => `${cssEscapeValue(k)}:${cssEscapeValue(v)}`)
    .join(";");
  return (
    `:root{${vars};color-scheme:${theme.mode}}` +
    `html,body{margin:0;background:transparent;color:hsl(var(--foreground));font:14px/1.5 ui-sans-serif,system-ui,sans-serif}`
  );
};

/**
 * The whole document of a frame: the policy first (nothing the author writes can come before it), then the base
 * style and the SDK, then the author's HTML as it is.
 */
export function buildFrameDocument(html: string, theme: FrameTheme): string {
  if (html.length > MAX_FRAME_HTML) throw new Error("the frame's HTML is too large");
  return (
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<style>${baseStyle(theme)}</style><script>${FRAME_SDK}</script></head><body>` +
    html
  );
}

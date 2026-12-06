import relaySource from "./relay.js?raw";
import preludeSource from "./worker-prelude.js?raw";

/**
 * The CSP of the sandbox frame, which is what keeps the extension's code off
 * the network. `default-src 'none'` covers fetch, XHR, WebSocket, EventSource,
 * images, fonts, media, prefetch and frames; the Worker is made from a blob:
 * URL by a document with this policy, so it inherits it (the harness checks
 * this in a real browser). `script-src` has no 'unsafe-eval', so eval and
 * `new Function` throw. `'unsafe-inline'` is for the relay only, which is
 * inline in the srcdoc; extension code is never inline, it is a blob Worker.
 */
export const SANDBOX_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' blob:",
  "worker-src blob:",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** The attributes of the frame. No allow-same-origin, ever: with allow-scripts it would let the code remove its own sandbox. */
export const SANDBOX_FLAGS = "allow-scripts";

/** The document of the frame: the policy, then the relay. */
export const SANDBOX_SRCDOC =
  `<!doctype html><meta charset="utf-8">` +
  `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">` +
  `<script>${relaySource.replace(/<\/script/gi, "<\\/script")}</script>`;

/** The guest runtime the Worker runs before the extension's code. */
export const WORKER_PRELUDE: string = preludeSource;

import { SANDBOX_FLAGS, SANDBOX_SRCDOC, WORKER_PRELUDE } from "./srcdoc";
import type { Spawned, Spawner } from "./host";

/**
 * Only the harness passes this: a frame with a part of the sandbox taken away,
 * to show that its checks notice (harness/main.ts). Nothing else may.
 */
export type IframeWeakening = { sandbox?: string | null; srcdoc?: string };

/**
 * The spawner that matters: an iframe with an opaque origin and a CSP
 * without network, running a Worker with the extension's code.
 *
 *   host --boot(code, port2)--> relay (iframe thread) --port2--> Worker
 *   host <=========== port1 (JSON, validated by the host) ===========> Worker
 *
 * The window `message` events from the frame carry only two things the host
 * acts on: `hello` (the frame says what origin it has, and the host refuses to
 * go on if it is not opaque) and `fatal`. They are accepted only from this
 * frame's own window. Anything the extension says arrives on the port.
 *
 * The frame is also killed if it loads a second time, which is what a
 * navigation looks like from outside. (The code cannot do it: it runs in the
 * Worker, which has no window. This is for a bug in the relay.)
 */
export function iframeSpawner(doc: Document = document, weaken: IframeWeakening = {}): Spawner {
  return (init, onFatal): Spawned => {
    const frame = doc.createElement("iframe");
    if (weaken.sandbox !== null) frame.setAttribute("sandbox", weaken.sandbox ?? SANDBOX_FLAGS);
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.setAttribute("allow", "");
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("tabindex", "-1");
    frame.title = `sandbox: ${init.name}`;
    frame.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden;pointer-events:none";
    frame.srcdoc = weaken.srcdoc ?? SANDBOX_SRCDOC;

    const channel = new MessageChannel();
    const win = doc.defaultView ?? window;
    let loads = 0;
    let done = false;

    const dispose = () => {
      if (done) return;
      done = true;
      win.removeEventListener("message", onMessage);
      frame.removeEventListener("load", onLoad);
      channel.port1.onmessage = null;
      channel.port1.close();
      frame.remove(); // takes the Worker with it
    };
    const fatal = (reason: string) => {
      if (done) return;
      onFatal(reason);
    };
    function onLoad() {
      loads++;
      if (loads > 1) fatal("the sandbox frame navigated");
    }
    function onMessage(e: MessageEvent) {
      if (e.source !== frame.contentWindow) return;
      const d = e.data as { t?: unknown; origin?: unknown; error?: unknown } | null;
      if (!d || typeof d !== "object") return;
      if (d.t === "hello") {
        if (e.origin !== "null" || d.origin !== "null") {
          fatal(`the sandbox frame is not sandboxed (its origin is ${String(d.origin).slice(0, 80)})`);
          return;
        }
        // The only thing sent into the frame: the code, and the port the Worker will talk to the host on.
        frame.contentWindow!.postMessage({ t: "boot", prelude: WORKER_PRELUDE, code: init.code }, "*", [channel.port2]);
      } else if (d.t === "fatal") {
        fatal(typeof d.error === "string" ? d.error.slice(0, 500) : "the sandbox failed");
      }
    }
    win.addEventListener("message", onMessage);
    frame.addEventListener("load", onLoad);
    doc.body.appendChild(frame);

    return { port: channel.port1, dispose };
  };
}

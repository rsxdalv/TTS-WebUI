import type { LogicHost } from "../schema-ui/host";
import { createSandbox, type Capability, type Sandbox, type SandboxOptions, type Spawner } from "./host";
import type { Json, Limits } from "./protocol";

/** What a page's logic is made of. The host decides this; a page file only names the functions it calls (`calls.logic`). */
export type LogicSource = {
  /** JavaScript that calls `tts.define({ state, fns })`. */
  code: string;
  /** The capability names the code may call through `ctx.cap`. */
  permissions?: readonly string[];
  capabilities?: Readonly<Record<string, Capability>>;
};

export type LogicHostOptions = {
  /** For messages: the page's id. */
  name: string;
  source: LogicSource;
  spawn: Spawner;
  /** The functions the page lists (`page.calls.logic`). One the code does not define is warned about once it is up. */
  expectFns?: readonly string[];
  limits?: Partial<Limits>;
  /** A dead sandbox is started again by the next call, this many times; after that calls fail with the reason. Default 3. */
  maxRestarts?: number;
  onLog?: SandboxOptions["onLog"];
  /** Where warnings go. Default console.warn. */
  warn?: (message: string) => void;
};

const NO_VALUES: Record<string, unknown> = Object.freeze({}) as Record<string, unknown>;

/**
 * The LogicHost of a page (the renderer's seam, schema-ui/host.ts) on top of the sandbox.
 *
 * - The sandbox starts when the page opens (this function is called), so the first call does not wait for the
 *   iframe. `values()` is empty until the logic is up.
 * - `$logic.x` is the logic's own state: `values()` returns one object until the code changes it with
 *   `ctx.setState`, then a new one, and the listeners hear it.
 * - `call(fn, body)` tells the logic `body` as `ctx.host` (the renderer has no other way to say the page state: it
 *   sends the call's evaluated `args`, or the whole state when the page gave none) and then runs `fn` with `body`
 *   as its argument.
 * - A sandbox that died (a call that did not answer in time, a limit, a crash) is started again by the next call,
 *   with a fresh logic state, up to `maxRestarts` times. The page then keeps working, minus a moment's wait.
 */
export function createLogicHost(opts: LogicHostOptions): LogicHost {
  const warn = opts.warn ?? ((m: string) => console.warn(`[logic ${opts.name}] ${m}`));
  const maxRestarts = opts.maxRestarts ?? 3;
  const listeners = new Set<() => void>();
  let values: Record<string, unknown> = NO_VALUES;
  let disposed = false;
  let starts = 0;
  let current: Promise<Sandbox> | null = null;
  let failure: string | null = null;

  const notify = () => listeners.forEach((l) => l());

  const start = (): Promise<Sandbox> => {
    starts++;
    const p: Promise<Sandbox> = createSandbox({
      code: opts.source.code,
      name: `logic ${opts.name}`,
      permissions: opts.source.permissions,
      capabilities: opts.source.capabilities,
      // a page's logic mostly waits for its backend (a model loads, speech is made), so a capability gets minutes, not seconds
      limits: { capTimeoutMs: 5 * 60_000, ...opts.limits },
      spawn: opts.spawn,
      onLog: (level, text) => (opts.onLog ?? ((l, t) => console[l === "log" ? "debug" : l](`[logic ${opts.name}] ${t}`)))(level, text),
      onState: (state) => {
        if (current !== p) return;
        values = state;
        notify();
      },
      onDead: (reason) => {
        if (current !== p) return;
        warn(`the sandbox stopped: ${reason}`);
        current = null; // the next call starts a new one
        failure = reason;
        notify();
      },
    }).then(
      (box) => {
        if (disposed || current !== p) {
          box.terminate();
          return box;
        }
        failure = null;
        values = box.state;
        for (const fn of opts.expectFns ?? []) if (!box.fns.includes(fn)) warn(`the page lists logic:${fn} but the code does not define it`);
        notify();
        return box;
      },
      (e) => {
        if (current === p) {
          current = null;
          failure = String(e instanceof Error ? e.message : e);
          warn(`could not start: ${failure}`);
        }
        throw e;
      }
    );
    current = p;
    p.catch(() => {}); // a start nobody called yet must not be an unhandled rejection
    return p;
  };

  if (opts.source.code) start();

  const sandbox = (): Promise<Sandbox> => {
    if (disposed) return Promise.reject(new Error("the page was closed"));
    if (current) return current;
    if (starts > maxRestarts) return Promise.reject(new Error(`the page's logic keeps stopping${failure ? ` (${failure})` : ""}`));
    return start();
  };

  return {
    values: () => values,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async call(fn, body) {
      const box = await sandbox();
      box.setHostState(body as Json);
      return box.call(fn, body as Json);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      const p = current;
      current = null;
      p?.then((box) => box.terminate(), () => {});
    },
  };
}

import {
  DEFAULT_LIMITS,
  ProtocolError,
  parseGuestMessage,
  sanitizeJson,
  stateSize,
  type GuestToHost,
  type HostToGuest,
  type Json,
  type Limits,
} from "./protocol";

/** The end of a MessagePort the host uses. A real MessagePort fits; tests give one end of a MessageChannel. */
export type PortLike = {
  postMessage(message: unknown): void;
  // `any` so that a real MessagePort (whose handler takes a MessageEvent) fits
  onmessage: ((e: any) => void) | null;
  close(): void;
};

export type Spawned = { port: PortLike; dispose(): void };

/**
 * Starts the sandbox: something that runs `code` (with the guest runtime in
 * front of it) with no way out except the port it hands back. `onFatal` is how
 * it says the code or the frame failed. The real one is iframeSpawner.
 */
export type Spawner = (init: { code: string; name: string }, onFatal: (reason: string) => void) => Spawned;

/** What the host offers the logic under a name. Whatever it returns goes back as JSON. */
export type Capability = (args: Json, info: { name: string; sandbox: string }) => unknown;

export type SandboxOptions = {
  /** The extension's logic: JavaScript that calls `tts.define(...)`. */
  code: string;
  /** For messages and the frame's title. */
  name?: string;
  /** The capabilities the code may call, by name. The manifest says them; the user approved them. Others are refused. */
  permissions?: readonly string[];
  /** What each capability does. A permitted name with no entry here is refused too. */
  capabilities?: Readonly<Record<string, Capability>>;
  limits?: Partial<Limits>;
  /** The logic changed its own state; `patch` is what changed. */
  onState?: (state: { [key: string]: Json }, patch: { [key: string]: Json }) => void;
  onLog?: (level: "log" | "warn" | "error", text: string) => void;
  /** The sandbox ended without `terminate()` (a timeout, a limit, a crash). A new one has to be made. */
  onDead?: (reason: string) => void;
  spawn: Spawner;
};

export type SandboxStatus = "booting" | "ready" | "dead";

export interface Sandbox {
  readonly status: SandboxStatus;
  /** Why it is dead. */
  readonly deadReason: string | null;
  /** The functions the logic defined. */
  readonly fns: readonly string[];
  /** The logic's own state now (what a page shows as $logic). */
  readonly state: { [key: string]: Json };
  /** Run a function of the logic. Resolves with its JSON answer; rejects with what it threw, or when the sandbox dies. */
  call(fn: string, args?: Json, opts?: { timeoutMs?: number }): Promise<Json>;
  /** Tell the logic the page state, which its functions read as `ctx.host`. Cheap to call on every change. */
  setHostState(state: Json): void;
  terminate(reason?: string): void;
}

type Pending = { resolve: (v: Json) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout>; fn: string };

/**
 * Starts a sandbox and resolves when its logic has said `ready`. Rejects when
 * the code fails to load, defines nothing or takes longer than bootTimeoutMs.
 */
export function createSandbox(opts: SandboxOptions): Promise<Sandbox> {
  const limits: Limits = { ...DEFAULT_LIMITS, ...opts.limits };
  const name = opts.name ?? "logic";
  const permitted = new Set(opts.permissions ?? []);

  let status: SandboxStatus = "booting";
  let deadReason: string | null = null;
  let fns: string[] = [];
  let state: { [key: string]: Json } = {};
  let nextId = 0;
  let hostStateJson = "";
  let hostState: Json | undefined;
  const calls = new Map<number, Pending>();
  let pendingCaps = 0;
  let windowStart = 0;
  let windowCount = 0;
  let bootTimer: ReturnType<typeof setTimeout> | undefined;
  let spawned: Spawned | undefined;
  let settleBoot: { resolve: (s: Sandbox) => void; reject: (e: Error) => void } | undefined;

  const send = (m: HostToGuest) => {
    if (status === "dead") return;
    spawned!.port.postMessage(m);
  };

  const die = (reason: string, silent = false) => {
    if (status === "dead") return;
    const wasBooting = status === "booting";
    status = "dead";
    deadReason = reason;
    clearTimeout(bootTimer);
    const err = new Error(`${name}: ${reason}`);
    for (const p of calls.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    calls.clear();
    if (spawned) {
      spawned.port.onmessage = null;
      spawned.dispose();
    }
    if (wasBooting) settleBoot?.reject(err);
    else if (!silent) opts.onDead?.(reason);
  };

  const sandbox: Sandbox = {
    get status() {
      return status;
    },
    get deadReason() {
      return deadReason;
    },
    get fns() {
      return fns;
    },
    get state() {
      return state;
    },
    call(fn, args = null, callOpts) {
      if (status !== "ready") return Promise.reject(new Error(`${name}: the sandbox is ${status === "dead" ? `dead (${deadReason})` : "not ready"}`));
      if (!fns.includes(fn)) return Promise.reject(new Error(`${name}: no function ${fn}`));
      if (calls.size >= limits.maxPendingCalls) return Promise.reject(new Error(`${name}: too many calls waiting`));
      let clean: Json;
      try {
        clean = sanitizeJson(args, limits);
      } catch (e) {
        return Promise.reject(e instanceof Error ? e : new Error(String(e)));
      }
      const id = ++nextId;
      const timeoutMs = callOpts?.timeoutMs ?? limits.callTimeoutMs;
      return new Promise<Json>((resolve, reject) => {
        // A function that never returns cannot be stopped, only taken away with the rest of the sandbox. Time spent
        // waiting for the host (a capability that is still working, like a speech model loading) is not the code
        // running away, so the watchdog looks again while one is pending; the capability has its own timeout.
        const pending: Pending = { resolve, reject, fn, timer: undefined as unknown as ReturnType<typeof setTimeout> };
        const arm = (): ReturnType<typeof setTimeout> =>
          setTimeout(() => {
            if (pendingCaps > 0 && calls.has(id)) {
              pending.timer = arm();
              return;
            }
            die(`${fn} did not answer within ${timeoutMs} ms`);
          }, timeoutMs);
        pending.timer = arm();
        calls.set(id, pending);
        send({ t: "call", id, fn, args: clean });
      });
    },
    setHostState(next) {
      let clean: Json;
      try {
        clean = sanitizeJson(next, limits);
      } catch {
        return; // a page state the guest cannot be told about; it keeps the last one
      }
      const j = JSON.stringify(clean);
      if (j === hostStateJson) return;
      hostStateJson = j;
      hostState = clean;
      if (status === "ready") send({ t: "host-state", state: clean });
    },
    terminate(reason = "terminated") {
      die(reason, true);
    },
  };

  const onCap = (m: Extract<GuestToHost, { t: "cap" }>) => {
    const reply = (r: { ok: true; value: Json } | { ok: false; error: string }) => send({ t: "cap-result", id: m.id, ...r } as HostToGuest);
    const handler = opts.capabilities?.[m.name];
    if (!permitted.has(m.name)) return reply({ ok: false, error: `permission denied: ${m.name}` });
    if (!handler || !Object.prototype.hasOwnProperty.call(opts.capabilities, m.name)) return reply({ ok: false, error: `no such capability: ${m.name}` });
    if (pendingCaps >= limits.maxPendingCaps) return reply({ ok: false, error: "too many capability calls waiting" });
    pendingCaps++;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      pendingCaps--;
      reply({ ok: false, error: `${m.name} timed out` });
    }, limits.capTimeoutMs);
    Promise.resolve()
      .then(() => handler(m.args, { name: m.name, sandbox: name }))
      .then((v) => sanitizeJson(v, limits))
      .then(
        (value) => {
          if (timedOut) return;
          clearTimeout(timer);
          pendingCaps--;
          reply({ ok: true, value });
        },
        (e) => {
          if (timedOut) return;
          clearTimeout(timer);
          pendingCaps--;
          // Only the message goes back: a stack or an error object would tell the code more about the host than it needs.
          reply({ ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 500) });
        }
      );
  };

  const onMessage = (raw: unknown) => {
    if (status === "dead") return;
    const now = Date.now();
    if (now - windowStart >= 1000) {
      windowStart = now;
      windowCount = 0;
    }
    if (++windowCount > limits.maxMessagesPerSecond) return die(`more than ${limits.maxMessagesPerSecond} messages in a second`);
    let m: GuestToHost;
    try {
      m = parseGuestMessage(raw, limits);
    } catch (e) {
      return die(e instanceof ProtocolError ? `bad message: ${e.message}` : "bad message");
    }
    switch (m.t) {
      case "ready":
        if (status !== "booting") return die("ready twice");
        status = "ready";
        clearTimeout(bootTimer);
        fns = m.fns;
        state = m.state;
        if (stateSize(state, limits) > limits.maxStateBytes) return die("the starting state is too large");
        if (hostState !== undefined) send({ t: "host-state", state: hostState });
        settleBoot?.resolve(sandbox);
        return;
      case "result": {
        const p = calls.get(m.id);
        if (!p) return; // answered after its timeout, or made up
        calls.delete(m.id);
        clearTimeout(p.timer);
        if (m.ok) p.resolve(m.value);
        else p.reject(new Error(m.error));
        return;
      }
      case "state": {
        if (status !== "ready") return die("state before ready");
        state = { ...state, ...m.patch };
        if (stateSize(state, limits) > limits.maxStateBytes) return die(`the state grew over ${limits.maxStateBytes} bytes`);
        opts.onState?.(state, m.patch);
        return;
      }
      case "cap":
        if (status !== "ready") return die("capability call before ready");
        return onCap(m);
      case "log":
        opts.onLog?.(m.level, m.text);
        return;
    }
  };

  return new Promise<Sandbox>((resolve, reject) => {
    settleBoot = { resolve, reject };
    bootTimer = setTimeout(() => die(`did not start within ${limits.bootTimeoutMs} ms`), limits.bootTimeoutMs);
    try {
      spawned = opts.spawn({ code: opts.code, name }, (reason) => die(reason));
    } catch (e) {
      clearTimeout(bootTimer);
      status = "dead";
      deadReason = String(e instanceof Error ? e.message : e);
      reject(e instanceof Error ? e : new Error(String(e)));
      return;
    }
    spawned.port.onmessage = (e) => onMessage(e.data);
  });
}

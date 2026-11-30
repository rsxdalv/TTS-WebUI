/**
 * Lane B, the wire format between the host (this frontend) and the sandboxed
 * logic of an extension.
 *
 * The logic is JavaScript an extension ships. It runs in a Worker inside an
 * opaque-origin iframe whose CSP allows no network (see ./srcdoc.ts), and it
 * talks to the host only through one MessagePort. Everything that crosses is
 * plain JSON; the host validates every message it receives from the guest, as
 * the guest is untrusted. This file is the contract both sides share. The
 * guest's half lives in ./worker-prelude.js (the `tts` global).
 *
 * Host to guest:
 *   call        run the logic function `fn` with `args`
 *   host-state  the page state, so a function can read it
 *   cap-result  the answer to a capability call the guest made
 * Guest to host:
 *   ready       the logic is defined: its function names and starting state
 *   result      the answer to a `call`
 *   state       a shallow patch of the logic's own state (`$logic` in a page)
 *   cap         call a capability the host offers (`host:` in a page)
 *   log         console output
 */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export const PROTOCOL_VERSION = 1;

export type HostToGuest =
  | { t: "call"; id: number; fn: string; args: Json }
  | { t: "host-state"; state: Json }
  | { t: "cap-result"; id: number; ok: true; value: Json }
  | { t: "cap-result"; id: number; ok: false; error: string };

export type GuestToHost =
  | { t: "ready"; v: number; fns: string[]; state: { [key: string]: Json } }
  | { t: "result"; id: number; ok: true; value: Json }
  | { t: "result"; id: number; ok: false; error: string }
  | { t: "state"; patch: { [key: string]: Json } }
  | { t: "cap"; id: number; name: string; args: Json }
  | { t: "log"; level: "log" | "warn" | "error"; text: string };

/** What the host puts up with from one sandbox. A guest over a limit is killed, not slowed down. */
export type Limits = {
  /** Largest single message, counted as the characters of its strings and keys plus a flat cost per value. */
  maxMessageBytes: number;
  maxDepth: number;
  /** Calls to the logic that wait for an answer. */
  maxPendingCalls: number;
  /** Capability calls of the guest that wait for an answer. */
  maxPendingCaps: number;
  /** The logic's state, counted like a message. */
  maxStateBytes: number;
  /** From spawn to the `ready` message. */
  bootTimeoutMs: number;
  /** One call; a runaway function cannot be interrupted, so a timeout kills the whole sandbox. Not counted while a capability call of the guest is pending. */
  callTimeoutMs: number;
  /** One capability call of the guest. */
  capTimeoutMs: number;
  /** Messages from the guest in one second. */
  maxMessagesPerSecond: number;
};

export const DEFAULT_LIMITS: Limits = {
  maxMessageBytes: 256 * 1024,
  maxDepth: 32,
  maxPendingCalls: 32,
  maxPendingCaps: 16,
  maxStateBytes: 256 * 1024,
  bootTimeoutMs: 5000,
  callTimeoutMs: 5000,
  capTimeoutMs: 30000,
  maxMessagesPerSecond: 500,
};

/** A message the guest sent that breaks the contract. The sandbox is killed for it. */
export class ProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProtocolError";
  }
}

const FLAT_COST = 8;

/**
 * A clean copy of `value` as JSON, or a ProtocolError. Only null, booleans,
 * finite numbers, strings, arrays and plain objects pass. `undefined` is
 * dropped from an object and is null in an array, as JSON.stringify does. A
 * `__proto__` key is refused: copying it with a spread or an assignment later
 * would set a prototype. The result is built here, so nothing of the guest's
 * objects (getters, prototypes, proxies) is kept.
 */
export function sanitizeJson(value: unknown, limits: Pick<Limits, "maxMessageBytes" | "maxDepth">, budget?: { left: number }): Json {
  const b = budget ?? { left: limits.maxMessageBytes };
  const spend = (n: number) => {
    b.left -= n;
    if (b.left < 0) throw new ProtocolError(`a value is over ${limits.maxMessageBytes} bytes`);
  };
  const go = (v: unknown, depth: number): Json => {
    if (depth > limits.maxDepth) throw new ProtocolError(`a value is nested deeper than ${limits.maxDepth}`);
    if (v === null || v === undefined) {
      spend(FLAT_COST);
      return null;
    }
    switch (typeof v) {
      case "boolean":
        spend(FLAT_COST);
        return v;
      case "number":
        if (!Number.isFinite(v)) throw new ProtocolError("a number is not finite");
        spend(FLAT_COST);
        return v;
      case "string":
        spend(FLAT_COST + v.length);
        return v;
      case "object": {
        if (Array.isArray(v)) {
          spend(FLAT_COST);
          const out: Json[] = [];
          for (let i = 0; i < v.length; i++) out.push(go(v[i], depth + 1));
          return out;
        }
        const proto = Object.getPrototypeOf(v);
        if (proto !== Object.prototype && proto !== null) throw new ProtocolError("a value is not plain data");
        spend(FLAT_COST);
        const out: { [key: string]: Json } = {};
        for (const key of Object.keys(v as object)) {
          if (key === "__proto__") throw new ProtocolError("a key is __proto__");
          const item = (v as Record<string, unknown>)[key];
          if (item === undefined) continue;
          spend(FLAT_COST + key.length);
          out[key] = go(item, depth + 1);
        }
        return out;
      }
      default:
        throw new ProtocolError(`a ${typeof v} is not data`);
    }
  };
  return go(value, 0);
}

const NAME = /^[A-Za-z_$][\w$.-]{0,127}$/;
const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const str = (v: unknown, what: string, max: number): string => {
  if (typeof v !== "string" || v.length > max) throw new ProtocolError(`${what} is not a string of at most ${max} characters`);
  return v;
};
const plainObject = (v: unknown, limits: Limits, what: string): { [key: string]: Json } => {
  const j = sanitizeJson(v, limits);
  if (j === null || typeof j !== "object" || Array.isArray(j)) throw new ProtocolError(`${what} is not an object`);
  return j;
};

/** A message from the guest, checked field by field; anything else is a ProtocolError. */
export function parseGuestMessage(raw: unknown, limits: Limits): GuestToHost {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new ProtocolError("a message is not an object");
  const m = raw as Record<string, unknown>;
  switch (m.t) {
    case "ready": {
      if (m.v !== PROTOCOL_VERSION) throw new ProtocolError(`protocol version ${String(m.v)}, this host speaks ${PROTOCOL_VERSION}`);
      if (!Array.isArray(m.fns) || m.fns.length > 256) throw new ProtocolError("fns is not a list");
      const fns = m.fns.map((f) => {
        const s = str(f, "a function name", 128);
        if (!NAME.test(s)) throw new ProtocolError(`"${s}" is not a function name`);
        return s;
      });
      return { t: "ready", v: PROTOCOL_VERSION, fns, state: plainObject(m.state, limits, "state") };
    }
    case "result": {
      if (!isId(m.id)) throw new ProtocolError("result has no id");
      if (m.ok === true) return { t: "result", id: m.id, ok: true, value: sanitizeJson(m.value, limits) };
      if (m.ok === false) return { t: "result", id: m.id, ok: false, error: str(m.error, "error", 2000) };
      throw new ProtocolError("result has no ok");
    }
    case "state":
      return { t: "state", patch: plainObject(m.patch, limits, "patch") };
    case "cap": {
      if (!isId(m.id)) throw new ProtocolError("cap has no id");
      const name = str(m.name, "a capability name", 128);
      if (!NAME.test(name)) throw new ProtocolError(`"${name}" is not a capability name`);
      return { t: "cap", id: m.id, name, args: sanitizeJson(m.args, limits) };
    }
    case "log": {
      const level = m.level === "warn" || m.level === "error" ? m.level : "log";
      return { t: "log", level, text: str(m.text, "log text", 4000) };
    }
    default:
      throw new ProtocolError(`unknown message type ${String(m.t).slice(0, 40)}`);
  }
}

/** The size the state counts as against maxStateBytes (the same measure as a message). */
export function stateSize(state: { [key: string]: Json }, limits: Pick<Limits, "maxDepth">): number {
  const budget = { left: Number.MAX_SAFE_INTEGER };
  sanitizeJson(state, { maxMessageBytes: Number.MAX_SAFE_INTEGER, maxDepth: limits.maxDepth }, budget);
  return Number.MAX_SAFE_INTEGER - budget.left;
}

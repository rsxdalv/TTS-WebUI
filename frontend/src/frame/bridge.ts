import {
  LIMITS,
  METHODS,
  parseRequest,
  type FrameManifest,
  type Permission,
  type Request,
  type Response,
} from "./protocol";

/** What the host does for a frame. The bridge decides whether a call is allowed; these do the work. */
export type HostActions = {
  resize(height: number): void;
  toast(t: { description: string; title?: string; kind: "info" | "error" }): void;
  playAudio(url: string): void;
  navigate(path: string): void;
};

/** The frame's own small store (the host backs it with localStorage under the frame's id). */
export type KV = { load(): Record<string, string>; save(rec: Record<string, string>): void };

export type BridgeOptions = {
  manifest: FrameManifest;
  actions: HostActions;
  kv: KV;
  /** The host's fetch; tests replace it. */
  fetch?: typeof fetch;
};

class Refused extends Error {}
const refuse = (m: string): never => {
  throw new Refused(m);
};

/** A package name that is an engine's route: dotted, like tts_webui_extension.kokoro. A bare word could be a host path. */
export const isEnginePackage = (pkg: string) => /^[A-Za-z0-9_]+(\.[A-Za-z0-9_-]+)+$/.test(pkg);

/**
 * The path and query of an engine call, or null. It must stay under /<pkg>/ exactly as written: no dot segments, no
 * encoded separators, no backslash, no scheme or host, so nothing resolves to another part of the app.
 */
export function enginePath(pkg: string, raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2048 || !isEnginePackage(pkg)) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return null;
  const prefix = `/${pkg}/`;
  if (!raw.startsWith(prefix)) return null;
  const q = raw.indexOf("?");
  const pathPart = q < 0 ? raw : raw.slice(0, q);
  const hash = raw.indexOf("#");
  if (hash >= 0) return null;
  if (/%2e|%2f|%5c|%00/i.test(pathPart)) return null;
  const segments = pathPart.slice(1).split("/");
  // the last segment may be empty (a trailing slash); no other one may be, and none is a dot segment
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (s === "." || s === "..") return null;
    if (s === "" && i !== segments.length - 1) return null;
  }
  try {
    const u = new URL(raw, "http://frame.invalid");
    if (u.origin !== "http://frame.invalid" || u.pathname !== pathPart) return null;
  } catch {
    return null;
  }
  return raw;
}

/** Where nav.go may go: the app's own pages, never an API or a file area. */
const NAV_AREAS = ["react", "tools", "extensions", "zero-gradio", "outputs"];
export function navPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 512) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(raw) || raw.includes("#")) return null;
  const q = raw.indexOf("?");
  const pathPart = q < 0 ? raw : raw.slice(0, q);
  if (/%2e|%2f|%5c|%00/i.test(pathPart)) return null;
  const segments = pathPart.split("/"); // "/a/b" -> ["", "a", "b"]
  if (segments[0] !== "") return null;
  if (pathPart === "/") return raw;
  if (!NAV_AREAS.includes(segments[1])) return null;
  // no dot segments, no empty segment in the middle (// would be a host); one trailing slash is fine
  for (let i = 1; i < segments.length; i++) {
    const s = segments[i];
    if (s === "." || s === ".." || (s === "" && i !== segments.length - 1)) return null;
  }
  return raw;
}

const FETCH_HEADERS = new Set(["content-type", "accept"]);

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

const text = (v: unknown, max: number, what: string): string => {
  if (typeof v !== "string") return refuse(`${what} must be a string`);
  return v.length > max ? v.slice(0, max) : v;
};

/**
 * The host side of the frame protocol. One bridge per frame; `handle` answers one request from it. A request
 * that is malformed, unknown or not permitted is answered with an error and does nothing.
 */
export function createBridge(opts: BridgeOptions) {
  const { manifest, actions, kv } = opts;
  const granted = new Set<Permission>(manifest.permissions);
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  const engineFetch = async (p: Record<string, unknown>) => {
    if (!manifest.engine) return refuse("no engine is set for this frame");
    const path = enginePath(manifest.engine, p.path);
    if (path === null) return refuse("path is outside the frame's engine");
    const method = p.method === undefined ? "GET" : p.method;
    if (method !== "GET" && method !== "POST") return refuse("method must be GET or POST");
    const headers: Record<string, string> = {};
    if (p.headers !== undefined) {
      if (typeof p.headers !== "object" || p.headers === null || Array.isArray(p.headers)) return refuse("headers must be an object");
      for (const [k, v] of Object.entries(p.headers)) {
        const name = k.toLowerCase();
        if (!FETCH_HEADERS.has(name)) return refuse(`header ${name} is not allowed`);
        if (typeof v !== "string" || v.length > 200 || /[\r\n]/.test(v)) return refuse(`header ${name} has a bad value`);
        headers[name] = v;
      }
    }
    let body: string | undefined;
    if (p.body !== undefined) {
      if (method === "GET") return refuse("a GET has no body");
      if (typeof p.body !== "string") return refuse("body must be a string");
      if (p.body.length > LIMITS.fetchBodyBytes) return refuse("body is too large");
      body = p.body;
    }
    const as = p.responseType === undefined ? "text" : p.responseType;
    if (as !== "text" && as !== "json" && as !== "dataUrl") return refuse("responseType: text, json or dataUrl");
    // omit: the engine needs none of the host's cookies; error on redirect: a redirect could leave the engine's prefix
    const res = await doFetch(path, { method, headers, body, credentials: "omit", redirect: "error", cache: "no-store" });
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > LIMITS.fetchResponseBytes) return refuse("the response is too large");
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > LIMITS.fetchResponseBytes) return refuse("the response is too large");
    const type = res.headers.get("content-type") ?? "";
    let out: unknown;
    if (as === "dataUrl") out = `data:${type.split(";")[0] || "application/octet-stream"};base64,${toBase64(bytes)}`;
    else {
      const s = new TextDecoder().decode(bytes);
      if (as === "json") {
        try {
          out = JSON.parse(s);
        } catch {
          return refuse("the response is not JSON");
        }
      } else out = s;
    }
    return { status: res.status, contentType: type, body: out };
  };

  const run = async (req: Request): Promise<unknown> => {
    const need = METHODS[req.method];
    if (need !== null && !granted.has(need)) return refuse(`permission denied: ${need}`);
    const p = req.params;
    switch (req.method) {
      case "ui.resize": {
        const h = p.height;
        if (typeof h !== "number" || !Number.isFinite(h)) return refuse("height must be a number");
        actions.resize(Math.min(LIMITS.maxHeight, Math.max(LIMITS.minHeight, Math.round(h))));
        return null;
      }
      case "ui.toast": {
        const kind = p.kind === "error" ? "error" : "info";
        actions.toast({
          description: text(p.description, LIMITS.toastText, "description"),
          title: p.title === undefined ? undefined : text(p.title, 120, "title"),
          kind,
        });
        return null;
      }
      case "audio.play": {
        const url = p.url;
        if (typeof url !== "string") return refuse("url must be a string");
        if (url.startsWith("data:")) {
          if (!/^data:audio\/[a-z0-9.+-]+(;[a-z0-9=.-]+)*;base64,/i.test(url) || url.length > LIMITS.audioDataBytes) {
            return refuse("only audio data: URLs of a limited size can be played");
          }
          actions.playAudio(url);
          return null;
        }
        const path = manifest.engine ? enginePath(manifest.engine, url) : null;
        if (path === null) return refuse("url must be audio data or a path under the frame's engine");
        actions.playAudio(path);
        return null;
      }
      case "engine.fetch":
        return engineFetch(p);
      case "nav.go": {
        const path = navPath(p.path);
        if (path === null) return refuse("that page cannot be opened from a frame");
        actions.navigate(path);
        return null;
      }
      case "storage.get": {
        const key = text(p.key, 100, "key");
        // an own string value only: a key like __proto__ or constructor must not reach Object's members
        const rec = kv.load();
        const v = Object.prototype.hasOwnProperty.call(rec, key) ? rec[key] : null;
        return typeof v === "string" ? v : null;
      }
      case "storage.set": {
        const key = text(p.key, 100, "key");
        // no prototype: there __proto__ is an ordinary key, not a setter
        const rec: Record<string, string> = Object.assign(Object.create(null), kv.load());
        if (p.value === null || p.value === undefined) delete rec[key];
        else rec[key] = text(p.value, LIMITS.storageBytes, "value");
        const size = Object.entries(rec).reduce((n, [k, v]) => n + k.length + v.length, 0);
        if (size > LIMITS.storageBytes) return refuse("the frame's storage is full");
        kv.save(rec);
        return null;
      }
    }
  };

  return {
    /** Answers one message from the frame; null when it was not a request at all (nothing is sent back). */
    async handle(data: unknown): Promise<Response | null> {
      const req = parseRequest(data);
      if (!req) return null;
      try {
        return { id: req.id, ok: true, result: await run(req) };
      } catch (e) {
        // Refused is a message written here for the frame; anything else (a network error, say) says only that it failed
        const error = e instanceof Refused ? e.message : e instanceof Error && e.name === "TypeError" ? "the request failed" : "failed";
        return { id: req.id, ok: false, error };
      }
    },
  };
}

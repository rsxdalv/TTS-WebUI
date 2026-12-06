/**
 * Lane D: untrusted free-form frames. The wire format between a sandboxed frame and the host.
 *
 * A frame is an HTML document in an iframe with an opaque origin (sandbox without allow-same-origin) and a CSP
 * that allows no network. Its only way out is a private MessageChannel to the host, and the host answers a request
 * only when the frame's manifest declared the permission for it. See documentation/core-rewrite/EXT-SANDBOX.md.
 */

/** Bumped when a message changes shape. A frame that sends another version is refused. */
export const PROTOCOL_VERSION = 1;

/** What a manifest can ask for. `ui.resize` needs none: a frame may always ask for its own height. */
export const PERMISSIONS = ["toast", "audio", "engine", "nav", "storage"] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** The methods a frame can call, and the permission each one needs (null: none). */
export const METHODS = {
  "ui.resize": null,
  "ui.toast": "toast",
  "audio.play": "audio",
  "engine.fetch": "engine",
  "nav.go": "nav",
  "storage.get": "storage",
  "storage.set": "storage",
} as const satisfies Record<string, Permission | null>;
export type Method = keyof typeof METHODS;

export const LIMITS = {
  /** One message from the frame, as JSON. */
  messageBytes: 4 * 1024 * 1024,
  /** A request body for engine.fetch. */
  fetchBodyBytes: 2 * 1024 * 1024,
  /** A response body engine.fetch hands back (text, JSON or a data: URL for binary). */
  fetchResponseBytes: 32 * 1024 * 1024,
  /** What a frame may keep with storage.set, all keys together. */
  storageBytes: 256 * 1024,
  /** audio.play with a data: URL. */
  audioDataBytes: 64 * 1024 * 1024,
  minHeight: 40,
  maxHeight: 6000,
  toastText: 400,
} as const;

/** What a frame is: the manifest a marketplace entry or an extension carries. */
export type FrameManifest = {
  /** Names the frame's own storage; letters, digits, dot, dash, underscore. */
  id: string;
  title: string;
  permissions: Permission[];
  /**
   * The package whose engine routes (/<pkg>/...) engine.fetch may reach. Without it engine.fetch is refused even
   * when the permission is declared.
   */
  engine?: string;
};

export type Request = { id: number | string; method: Method; params: Record<string, unknown> };
export type Response = { id: number | string; ok: true; result: unknown } | { id: number | string; ok: false; error: string };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** A request from the frame, or null when it is not one. Everything a frame sends is data to check, never trusted. */
export function parseRequest(data: unknown): Request | null {
  if (!isPlainObject(data)) return null;
  const { id, method, params } = data;
  if (typeof id !== "number" && typeof id !== "string") return null;
  if (typeof id === "string" && id.length > 64) return null;
  if (typeof method !== "string" || !Object.prototype.hasOwnProperty.call(METHODS, method)) return null;
  if (params !== undefined && !isPlainObject(params)) return null;
  try {
    // structured clone gives plain data, but a huge one is still refused before anything reads it
    if (JSON.stringify(data).length > LIMITS.messageBytes) return null;
  } catch {
    return null;
  }
  return { id, method: method as Method, params: (params as Record<string, unknown>) ?? {} };
}

const ID = /^[A-Za-z0-9._-]{1,64}$/;

/** A manifest, or the reason it is refused. Unknown permissions are refused, not ignored: a typo must not widen or narrow silently. */
export function parseManifest(data: unknown): { ok: true; manifest: FrameManifest } | { ok: false; error: string } {
  if (!isPlainObject(data)) return { ok: false, error: "the manifest is not an object" };
  const { id, title, permissions, engine } = data;
  if (typeof id !== "string" || !ID.test(id)) return { ok: false, error: "id: letters, digits, . - _ (1-64)" };
  if (typeof title !== "string" || !title.trim() || title.length > 120) return { ok: false, error: "title is required (up to 120 characters)" };
  if (!Array.isArray(permissions)) return { ok: false, error: "permissions must be a list" };
  const known = new Set<string>(PERMISSIONS);
  for (const p of permissions) {
    if (typeof p !== "string" || !known.has(p)) return { ok: false, error: `unknown permission ${JSON.stringify(p)}` };
  }
  if (engine !== undefined && (typeof engine !== "string" || !ID.test(engine))) return { ok: false, error: "engine: a package name" };
  if (permissions.includes("engine") && engine === undefined) return { ok: false, error: "the engine permission needs an engine package" };
  return { ok: true, manifest: { id, title, permissions: [...new Set(permissions)] as Permission[], engine } };
}

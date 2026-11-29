/**
 * Hugging Face Spaces as a source of models. A Space runs on someone else's
 * machine; this app can show it in a sandboxed frame, or link out when the Space
 * refuses to be framed (each Space decides: its own `frame-ancestors`).
 *
 * Nothing here trusts an address typed by a person: the frame address is built
 * from a validated Space id (or the `host` Hugging Face's API reports, when it
 * is an https://<name>.hf.space address).
 */

export type SpaceInfo = {
  id: string;
  /** https://<subdomain>.hf.space, the address that can be framed. */
  host: string;
  /** RUNNING, SLEEPING, BUILDING, RUNTIME_ERROR, ... as Hugging Face reports it. */
  stage: string | null;
  sdk: string | null;
  hardware: string | null;
  /** true: may be framed here; false: refuses; null: could not tell. */
  embeddable: boolean | null;
  /** Why embeddable is what it is, one line. */
  why: string;
};

const ID = /^([A-Za-z0-9][A-Za-z0-9._-]{0,95})\/([A-Za-z0-9][A-Za-z0-9._-]{0,95})$/;
const HOST = /^https:\/\/[a-z0-9-]+\.hf\.space$/;

export const parseSpaceId = (id: string): { owner: string; name: string } | null => {
  const m = ID.exec(id);
  return m ? { owner: m[1], name: m[2] } : null;
};

export const spaceHref = (id: string) => `/spaces/${id}`;

/** The page of the Space on huggingface.co (never framed: it sends X-Frame-Options: DENY). */
export const spacePageUrl = (id: string) => `https://huggingface.co/spaces/${id}`;

/** The embed address Hugging Face gives a Space: owner-name, lower case, `.` and `_` as `-`. */
export const guessHost = (id: string): string | null => {
  const p = parseSpaceId(id);
  if (!p) return null;
  const sub = `${p.owner}-${p.name}`.toLowerCase().replace(/[._]/g, "-");
  const host = `https://${sub}.hf.space`;
  return HOST.test(host) ? host : null;
};

/**
 * Whether a page with these two headers may be framed by `origin`. No header at
 * all means yes. `frame-ancestors` lists who may; X-Frame-Options DENY or
 * SAMEORIGIN means no (we are never the same origin as hf.space).
 */
export const framingAllowed = (csp: string | null, xfo: string | null, origin: string): boolean => {
  if (xfo && /^\s*(deny|sameorigin)\b/i.test(xfo)) return false;
  const directive = (csp ?? "")
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.toLowerCase().startsWith("frame-ancestors"));
  if (!directive) return true;
  const sources = directive.split(/\s+/).slice(1);
  if (sources.includes("'none'")) return false;
  return sources.some((s) => s === "*" || s === origin || s === "https:" || (origin.startsWith("https:") && s === "https://*"));
};

type ApiSpace = {
  host?: string;
  sdk?: string;
  runtime?: { stage?: string; hardware?: { current?: string | null } };
};

const WITHIN = 15000;
const timed = (ms = WITHIN) => AbortSignal.timeout(ms);

/**
 * Asks Hugging Face about a Space (its API, then one HEAD of its embed address
 * for the framing headers). Reads only; sends nothing the person typed.
 */
export const probeSpace = async (id: string): Promise<SpaceInfo> => {
  if (!parseSpaceId(id)) throw new Error("That is not a Space id (owner/name).");
  let api: ApiSpace = {};
  let apiNote = "";
  try {
    const r = await fetch(`https://huggingface.co/api/spaces/${id}`, { signal: timed(), referrerPolicy: "no-referrer" });
    if (r.ok) api = (await r.json()) as ApiSpace;
    else apiNote = `Hugging Face answered ${r.status} for its API`;
  } catch {
    apiNote = "could not reach Hugging Face's API";
  }
  const host = api.host && HOST.test(api.host) ? api.host : guessHost(id);
  if (!host) throw new Error("Could not work out this Space's address.");
  const info: SpaceInfo = {
    id,
    host,
    stage: api.runtime?.stage ?? null,
    sdk: api.sdk ?? null,
    hardware: api.runtime?.hardware?.current ?? null,
    embeddable: null,
    why: apiNote || "not checked",
  };
  try {
    const r = await fetch(`${host}/`, { method: "HEAD", signal: timed(), referrerPolicy: "no-referrer" });
    if (!r.ok) {
      info.why = `the Space answered ${r.status}${r.status === 503 ? " (sleeping or in error)" : ""}`;
      return info;
    }
    const ok = framingAllowed(
      r.headers.get("content-security-policy"),
      r.headers.get("x-frame-options"),
      window.location.origin,
    );
    info.embeddable = ok;
    info.why = ok
      ? "the Space sends no rule against framing it here"
      : "the Space's own headers (frame-ancestors) refuse to be framed by other sites";
  } catch {
    info.why = "could not reach the Space to read its framing rules";
  }
  return info;
};

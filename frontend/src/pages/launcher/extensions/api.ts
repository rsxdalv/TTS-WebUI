// The calls of the extension pages. The launcher's API (/api/ext/*) is on the control port only; the normal port has
// a read-only copy of the list (/api/go-data/ext/list) and nothing that changes an extension.
import { client } from "../client";
import type { StepMessage } from "../install-steps";
import type { CacheChoice, GPUAsk, ListAnswer, Op } from "./types";

export const READ_ONLY_LIST = "/api/go-data/ext/list";

/** The list, and whether this port can change what is on it. */
export async function fetchExtensionList(): Promise<{ list: ListAnswer; canManage: boolean }> {
  let r = await client("/api/ext/list");
  const canManage = r.status !== 404;
  if (!canManage) r = await fetch(READ_ONLY_LIST, { cache: "no-store" });
  if (!canManage && r.status === 404) throw new Error("The running server is older than this page. Restart TTS WebUI.");
  const body = await r.json().catch(() => null);
  if (!r.ok || !body) throw new Error(body?.error ?? `HTTP ${r.status}`);
  return { list: body, canManage };
}

/**
 * Streams an install-style operation. Output arrives as NDJSON: {"line": "..."} per line, {"plan": [...]} and
 * {"step": {...}} for the steps (install-steps.ts), then {"done": true, "ok": bool}.
 */
export async function runOp(
  op: Op,
  packageName: string,
  onLine: (line: string) => void,
  gpu?: string,
  signal?: AbortSignal,
  audioRow?: string,
  onStep?: (m: StepMessage) => void,
  cache?: CacheChoice,
): Promise<boolean | GPUAsk> {
  const r = await client(`/api/ext/op/${op}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      package_name: packageName,
      ...(gpu ? { gpu } : {}),
      ...(audioRow ? { audiocpp_row: audioRow } : {}),
      ...(gpu && cache ? { model_cache: cache.kind } : {}),
      ...(gpu && cache?.kind === "custom" ? { model_cache_path: cache.path.trim() } : {}),
    }),
    signal,
  });
  if (op === "latest-version") {
    const body = await r.json();
    onLine(typeof body === "string" ? body : (body.error ?? JSON.stringify(body)));
    return r.ok;
  }
  if (!r.ok || !r.body) {
    const body = await r.json().catch(() => ({}));
    if (r.status === 409 && body.needs === "gpu_choice") return body as GPUAsk;
    onLine(`Error: ${body.error ?? `HTTP ${r.status}`}`);
    return false;
  }
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let ok = false;
  const handle = (text: string) => {
    if (!text.trim()) return;
    const msg = JSON.parse(text);
    if (typeof msg.line === "string") onLine(msg.line);
    if (msg.plan || msg.step) onStep?.(msg as StepMessage);
    if (msg.done) ok = !!msg.ok;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: !done });
    const parts = buf.split("\n");
    buf = parts.pop() ?? "";
    parts.forEach(handle);
    if (done) break;
  }
  handle(buf);
  return ok;
}

export async function setExtensionEnabled(packageName: string, enabled: boolean): Promise<void> {
  const r = await client("/api/ext/enabled", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ package_name: packageName, enabled }),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
}

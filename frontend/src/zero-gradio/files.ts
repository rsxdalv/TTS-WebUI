/**
 * A file reference from a backend ({ url }) as a URL this page can load.
 * `base` is the backend's address: "/pkg" (same origin, through the router) or
 * "http://host:port". Only the path of the reference is used, so a backend that
 * answers with its own absolute address, or already with the router prefix
 * (Gradio under GRADIO_ROOT_PATH), still ends up on `base`.
 */
export function fileUrl(base: string, f: { url?: string } | null | undefined): string | null {
  if (!f?.url) return null;
  try {
    const clean = base.replace(/\/$/, "");
    const basePath = new URL(clean, globalThis.location?.origin ?? "http://localhost").pathname.replace(/\/$/, "");
    const u = new URL(f.url, "http://x");
    const path = basePath && u.pathname.startsWith(basePath + "/") ? u.pathname.slice(basePath.length) : u.pathname;
    return clean + path + u.search;
  } catch {
    return null;
  }
}

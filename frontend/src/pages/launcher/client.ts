// The launcher's API (/api/steps, /api/app, /api/ext, /api/launcher) is served by
// the control port, the same origin as this page, behind a token that the page
// load put in a cookie (SameSite=Strict, HttpOnly): nothing here holds it. A
// change is JSON, so a POST without a body sends {}.
export async function client(path: string, init?: RequestInit): Promise<Response> {
  const post = (init?.method ?? "GET").toUpperCase() !== "GET";
  const headers = new Headers(init?.headers);
  if (post && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const res = await fetch(path, { ...init, headers, body: post ? (init?.body ?? "{}") : init?.body });
  // Each launcher run has its own token. A page that was loaded before a
  // restart is refused; say that instead of letting callers fail on the text.
  if (res.status === 403) {
    const text = await res.clone().text();
    if (text.startsWith("forbidden: missing or invalid token")) {
      throw new Error("The launcher was restarted after this page loaded. Reload the page.");
    }
  }
  return res;
}

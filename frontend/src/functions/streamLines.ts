/**
 * A POST whose answer streams one JSON object per line: {"line": "..."} for the progress, and a last
 * {"done": true, "ok": bool} (the install, restore and similar routes of the Go side). `onLine` is called with each
 * progress line as it arrives; the result is `ok` of the last object. A refusal before anything streams (the
 * control port only, nothing to do, busy) is thrown with the server's message.
 */
export const postStream = async (
  path: string,
  body: unknown,
  onLine: (line: string) => void,
  signal?: AbortSignal
): Promise<boolean> => {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `${response.status}`);
  if (!response.body) return false;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let ok = false;
  const take = (text: string) => {
    if (!text) return;
    let message: { line?: string; done?: boolean; ok?: boolean };
    try {
      message = JSON.parse(text);
    } catch {
      return; // not one of ours: skipped
    }
    if (message.line) onLine(message.line);
    if (message.done) ok = message.ok === true;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end: number;
    while ((end = buffer.indexOf("\n")) >= 0) {
      take(buffer.slice(0, end).trim());
      buffer = buffer.slice(end + 1);
    }
  }
  take(buffer.trim()); // a last object with no newline
  return ok;
};

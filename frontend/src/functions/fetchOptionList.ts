/**
 * The options of a dropdown that a Python engine lists (POST /api/gradio/<name>): a list of strings, or none when the
 * call fails (the engine is not installed or not running: the answer is a 502 with an error body, not a list). A
 * dropdown that stores the error body as its options crashes the page the first time it maps over them.
 */
export async function fetchOptionList(url: string): Promise<string[]> {
  try {
    const response = await fetch(url, { method: "POST" });
    if (!response.ok) return [];
    const result = await response.json();
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}

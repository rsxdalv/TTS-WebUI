import { describe, expect, it } from "vitest";
import { consoleLines, emptyConsoleText, isNeverStarted, lastLines, logsPath } from "./consoleModel";

describe("the engine console's lines", () => {
  it("takes the stream marker off and keeps which lines went to the error stream", () => {
    expect(consoleLines(["[stderr] Traceback (most recent call last):", "listening on 7861"])).toEqual([
      { text: "Traceback (most recent call last):", stderr: true },
      { text: "listening on 7861", stderr: false },
    ]);
  });

  it("the failure banner shows the last lines, and all of them when there are fewer", () => {
    const lines = Array.from({ length: 12 }, (_, i) => `l${i}`);
    expect(lastLines(lines, 3)).toEqual(["l9", "l10", "l11"]);
    expect(lastLines(["a", "b"], 8)).toEqual(["a", "b"]);
    expect(lastLines([], 8)).toEqual([]);
  });

  it("an engine the app has not started is an empty console, not an error", () => {
    expect(isNeverStarted("extension not found")).toBe(true);
    expect(isNeverStarted("loopback only")).toBe(false);
    expect(emptyConsoleText("shim")).toContain("Gradio-free shim");
    expect(emptyConsoleText("gradio")).toContain("Gradio engine");
  });

  it("asks the route for one variant and a line count", () => {
    expect(logsPath("/api/go-data/engines/tts_webui_extension.bark", "shim", 40)).toBe("/api/go-data/engines/tts_webui_extension.bark/logs?variant=shim&tail=40");
  });
});

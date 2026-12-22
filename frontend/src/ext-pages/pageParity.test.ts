// @vitest-environment node
// L4, page parity (pageParity.ts). Kokoro's real /config (scripts/zero-gradio/fixtures) must come out equal; a tab with the faults the
// converter can have must come out as a difference, each named. With ZG_L4_IN (a folder of <package>/real.json written by the zero-gradio
// matrix) it also runs every tab in it and writes the results to ZG_L4_OUT.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Config } from "../zero-gradio/engine";
import { pageParity } from "./pageParity";

const fixtures = path.join(__dirname, "..", "..", "scripts", "zero-gradio", "fixtures");
const kokoro: Config = JSON.parse(fs.readFileSync(path.join(fixtures, "kokoro.config.json"), "utf8"));
const PKG = "tts_webui_extension.kokoro";

/** A tab: a textbox, a number, a file input, a button, an output textbox; the button calls `go(text, number, file) -> out`. */
const tab = (over: Partial<Record<string, any>> = {}): Config => ({
  version: "5",
  layout: { id: 0, children: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }] },
  components: [
    { id: 1, type: "textbox", props: { label: "Text", value: "hello", lines: 1 } },
    { id: 2, type: "number", props: { label: "Count", value: null } },
    { id: 3, type: over.third ?? "textbox", props: { label: "Third", value: "t" } },
    { id: 4, type: "button", props: { value: "Go", variant: "primary" } },
    { id: 5, type: "textbox", props: { label: "Out", value: "", interactive: false } },
  ],
  dependencies: [{ id: 0, api_name: "go", targets: [[4, "click"]], inputs: [1, 2, 3], outputs: [5], trigger_after: null, backend_fn: true }],
});

describe("page parity of an ejected page", () => {
  it("Kokoro: every button calls what the Gradio page calls, with the same data, and fills the same fields", async () => {
    const r = await pageParity(kokoro, { pkg: PKG, id: "kokoro-tts", name: "Kokoro" });
    expect(r.build).toEqual({ ok: true, reasons: [] });
    expect(r.buttons.map((b) => b.button).sort()).toEqual(["Download UniDic Dictionary (Required)", "Generate", "Tokenize", "Unload Model"]);
    for (const b of r.buttons) expect(b.diffs, b.button).toEqual([]);
    expect(r.verdict).toBe("pass");
    expect(r.events.ejected).toBeGreaterThanOrEqual(4);
  });

  it("a number with no value starts empty and sends null, as Gradio's page does, and one the engine answers null stays null", async () => {
    const r = await pageParity(tab(), { pkg: "tts_webui_extension.fake" });
    expect(r.build.ok).toBe(true);
    expect(r.buttons).toHaveLength(1);
    expect(r.buttons[0].diffs).toEqual([]);
    expect(r.verdict).toBe("pass");
  });

  it("an input the page cannot edit (a file) sends the component's own value, as Gradio's page does", async () => {
    const cfg = tab({ third: "file" });
    cfg.components[2].props.value = null; // nothing uploaded yet
    const r = await pageParity(cfg, { pkg: "tts_webui_extension.fake" });
    expect(r.buttons[0].diffs).toEqual([]);
  });

  it("a dropdown with nothing picked sends null, not an empty text, and not its first choice", async () => {
    const cfg = tab({ third: "dropdown" });
    Object.assign(cfg.components[2].props, { value: null, choices: [["A", "a"], ["B", "b"]] });
    const r = await pageParity(cfg, { pkg: "tts_webui_extension.fake" });
    expect(r.buttons[0].diffs).toEqual([]);
  });

  /** go1(text) -> status (hidden), clip (audio, hidden from nobody); go2(status, clip) -> out: a second step reads what the first answered. */
  const chain = (): Config => ({
    version: "5",
    layout: { id: 0, children: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }] },
    components: [
      { id: 1, type: "textbox", props: { label: "Text", value: "hello", lines: 1 } },
      { id: 2, type: "textbox", props: { label: "Status", value: "", visible: false } },
      { id: 3, type: "audio", props: { label: "Clip", interactive: false } },
      { id: 4, type: "button", props: { value: "Go" } },
      { id: 5, type: "textbox", props: { label: "Out", value: "", interactive: false } },
    ],
    dependencies: [
      { id: 0, api_name: "first", targets: [[4, "click"]], inputs: [1], outputs: [2, 3], trigger_after: null, backend_fn: true },
      { id: 1, api_name: "second", targets: [[null, "then"]], inputs: [2, 3], outputs: [5], trigger_after: 0, backend_fn: true },
    ],
  });

  it("a step reads what the step before it answered, even into a hidden component, and a clip is passed on as the engine gave it", async () => {
    const r = await pageParity(chain(), { pkg: "tts_webui_extension.fake" });
    expect(r.buttons[0].diffs).toEqual([]);
    expect(r.buttons[0].steps).toEqual(["first", "second"]);
    expect(r.verdict).toBe("pass");
  });

  it("an icon button is a button of the page, and its click is compared like any other", async () => {
    const cfg = tab();
    cfg.components.push({ id: 6, type: "iconbutton", props: { value: "refresh" } });
    cfg.layout.children!.push({ id: 6 });
    cfg.dependencies.push({ id: 1, api_name: "refresh_models", targets: [[6, "click"]], inputs: [1], outputs: [5], trigger_after: null, backend_fn: true });
    const r = await pageParity(cfg, { pkg: "tts_webui_extension.fake" });
    expect(r.build.ok).toBe(true);
    expect(r.buttons.map((b) => b.button).sort()).toEqual(["Go", "refresh"]);
    expect(r.verdict).toBe("pass");
    expect(r.diagnostics.join("\n")).not.toContain("iconbutton");
  });

  it("a Tabs that also holds other things becomes a page that builds", async () => {
    const cfg = tab();
    cfg.components.push({ id: 6, type: "tabs", props: {} }, { id: 7, type: "markdown", props: { value: "between" } }, { id: 8, type: "tabitem", props: { label: "One" } });
    cfg.layout.children!.push({ id: 6, children: [{ id: 7 }, { id: 8, children: [{ id: 1 }] }] });
    const r = await pageParity(cfg, { pkg: "tts_webui_extension.fake" });
    expect(r.build, JSON.stringify(r.build)).toEqual({ ok: true, reasons: [] });
  });

  it("two events on one button, or a button with nothing to call, are named", async () => {
    const cfg = tab();
    cfg.dependencies.push({ id: 1, api_name: "also", targets: [[4, "click"]], inputs: [1], outputs: [5], trigger_after: null, backend_fn: true });
    const r = await pageParity(cfg, { pkg: "tts_webui_extension.fake" });
    expect(r.verdict).toBe("diff");
    expect(r.buttons[0].diffs.join("\n")).toMatch(/Gradio page calls \["go","also"\]/);
  });

  it("an event that is not a click is counted as not converted", async () => {
    const cfg = tab();
    cfg.dependencies.push({ id: 1, api_name: "on_change", targets: [[1, "change"]], inputs: [1], outputs: [5], trigger_after: null, backend_fn: true });
    const r = await pageParity(cfg, { pkg: "tts_webui_extension.fake" });
    expect(r.events).toEqual({ total: 2, ejected: 1 });
    expect(r.diagnostics.join("\n")).toContain('"change"');
  });

  it("a tab with no buttons has nothing to eject", async () => {
    const cfg = tab();
    cfg.components = cfg.components.filter((c) => c.type !== "button");
    cfg.dependencies = [];
    expect((await pageParity(cfg, { pkg: "tts_webui_extension.fake" })).verdict).toBe("nothing-to-eject");
  });
});

// the zero-gradio matrix: every tab it built, one result.json-sibling real.json each
const IN = process.env.ZG_L4_IN;
describe.skipIf(!IN)("every tab of the catalog (ZG_L4_IN)", () => {
  it("is converted and compared", async () => {
    const out: Record<string, unknown> = {};
    for (const dir of fs.readdirSync(IN!).sort()) {
      const file = path.join(IN!, dir, "real.json");
      if (!fs.existsSync(file)) continue;
      // Python writes Infinity and NaN (a State's time_to_live); JSON has neither
      const real = JSON.parse(fs.readFileSync(file, "utf8").replace(/\b-?Infinity\b|\bNaN\b/g, "null"));
      if (!real.ok) continue;
      try {
        out[real.package] = await pageParity(real.config, { pkg: real.package });
      } catch (e) {
        out[real.package] = { package: real.package, verdict: "error", error: String((e as Error).message ?? e).slice(0, 300) };
      }
    }
    fs.writeFileSync(process.env.ZG_L4_OUT ?? "l4.json", JSON.stringify(out, null, 1));
    expect(Object.keys(out).length).toBeGreaterThan(0);
  }, 600000);
});

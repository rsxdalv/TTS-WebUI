import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SchemaView } from "./SchemaView";
import { compile, checkPageJson, VOCABULARY, type Page, type PageNode } from "./contract";
import { HOST_CAPABILITIES, type PageOptions } from "./host";
import { dropAccept, normalizeOptions, selectOptions } from "./NodeRenderer";
import chatterbox from "./pages/chatterbox.json";
import demo from "./pages/demo.json";

const trusted: PageOptions = { trust: "trusted", resolveExt: () => undefined };
const html = (json: unknown, options: PageOptions = trusted) => renderToStaticMarkup(<SchemaView json={json} options={options} />);

// The server render is the first paint of a page: the state is the page's declared values.
function pageOf(state: Record<string, unknown>, children: Array<PageNode | string>): Page {
  const r = compile({ type: "EnginePage", props: { id: "t", title: "T", state: state as any }, children }, { trust: "trusted", hostCapabilities: HOST_CAPABILITIES });
  expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
  return r.page!;
}
const el = (type: string, props: Record<string, any> = {}, children?: Array<PageNode | string>): PageNode => ({ type, props, ...(children ? { children } : {}) });

describe("text and layout", () => {
  it("fills {{ }} holes in text and in template props", () => {
    const out = html(pageOf({ name: "Ada", n: 3 }, [el("p", {}, ["Hello {{name}}, {{n + 1}} items"]), el("Card", { title: "Card for {{name}}" })]));
    expect(out).toContain("Hello Ada, 4 items");
    expect(out).toContain("Card for Ada");
  });
  it("applies className to html tags", () => {
    expect(html(pageOf({}, [el("div", { className: "box a-b" }, ["x"])]))).toContain('class="box a-b"');
  });
});

describe("a page that fails the check is not drawn", () => {
  const good = pageOf({}, [el("p", {}, ["visible"])]);
  it("draws a good page", () => {
    expect(html(good)).toContain("visible");
    expect(html(good)).not.toContain("page-rejected");
  });
  it("rejects a tag outside the vocabulary", () => {
    const bad = { ...good, root: { type: "div", children: [{ type: "Script", props: {} }, el("p", {}, ["visible"])] } };
    const out = html(bad);
    expect(out).toContain("page-rejected");
    expect(out).not.toContain("visible");
  });
  it("rejects a capability this host does not offer", () => {
    const r = compile({ type: "EnginePage", props: { id: "t", title: "T", state: {} }, children: [el("Button", { onClick: "host:formatDisk" }, ["go"])] }, { trust: "trusted" });
    expect(r.ok).toBe(true); // well formed, so the compiler accepts the name...
    const out = html(r.page);
    expect(out).toContain("page-rejected"); // ...and this host does not
    expect(out).toContain("formatDisk");
  });
  it("rejects what is not a schema 1 page, and a class that could cover the host's UI when untrusted", () => {
    expect(html({ schema: 2 })).toContain("page-rejected");
    expect(html(null)).toContain("page-rejected");
    const fixed = pageOf({}, [el("div", { className: "fixed inset-0" }, ["covers"])]);
    expect(html(fixed, { resolveExt: () => undefined })).toContain("page-rejected");
    expect(html(fixed, trusted)).toContain("covers");
  });
});

describe("control flow", () => {
  it("<Show> draws its children when the expression holds", () => {
    const show = el("Show", { when: "model == 'v2' && !chunked" }, ["yes"]);
    expect(html(pageOf({ model: "v2", chunked: false }, [show]))).toContain("yes");
    expect(html(pageOf({ model: "v1", chunked: false }, [show]))).not.toContain("yes");
    expect(html(pageOf({ model: "v2", chunked: true }, [show]))).not.toContain("yes");
  });
  it("<For> repeats its children with the item and the index", () => {
    const out = html(pageOf({ items: ["a", "b", "c"] }, [el("ul", {}, [el("For", { each: "items", as: "x", index: "i" }, [el("li", {}, ["{{i}}:{{x}}"])])])]));
    expect(out).toContain("<li>0:a</li><li>1:b</li><li>2:c</li>");
  });
  it("<For> nests, and an inner variable does not leak out", () => {
    const out = html(pageOf({ rows: [[1, 2], [3]] }, [el("For", { each: "rows", as: "r" }, [el("For", { each: "r", as: "c" }, [el("span", {}, ["{{c}}"])]), el("hr")])]));
    expect(out).toContain("<span>1</span><span>2</span><hr/><span>3</span><hr/>");
  });
  it("<For> over something that is not a list draws nothing", () => {
    expect(html(pageOf({ n: 3 }, [el("For", { each: "n", as: "x" }, [el("strong", {}, ["B"])])]))).not.toContain("<strong>");
  });
  it("<Match> shows the <Case> that is, else the <Default>", () => {
    const m = (v: string) =>
      html(pageOf({ mode: v }, [el("Match", { value: "mode" }, [el("Case", { is: "'a'" }, ["is-a"]), el("Case", { is: "'b'" }, ["is-b"]), el("Default", {}, ["other"])])]));
    expect(m("a")).toContain("is-a");
    expect(m("b")).toContain("is-b");
    expect(m("zzz")).toContain("other");
    expect(m("zzz")).not.toContain("is-a");
  });
});

describe("inputs", () => {
  it("a Slider shows the state's value, fills its label, and is bound by name", () => {
    const s = el("Slider", { bind: "t", label: "Temp {{t}}", min: 0, max: 2, step: 0.1 });
    expect(html(pageOf({ t: 1.5 }, [s]))).toContain('value="1.5"');
    expect(html(pageOf({ t: 1.5 }, [s]))).toContain("Temp 1.5");
    expect(html(pageOf({ t: 1.5 }, [s]))).toContain('name="t"');
  });
  it("TextArea, TextInput, NumberInput and Toggle read their bound fields, also nested ones", () => {
    const out = html(
      pageOf({ text: "hello", name: "Ada", n: 7, opts: { on: true } }, [
        el("TextArea", { bind: "text", label: "T" }),
        el("TextInput", { bind: "name", label: "Name" }),
        el("NumberInput", { bind: "n", label: "N" }),
        el("Toggle", { bind: "opts.on", label: "On" }),
      ])
    );
    expect(out).toContain("hello");
    expect(out).toContain('value="Ada"');
    expect(out).toContain('value="7"');
    expect(out).toMatch(/role="switch"[^>]*aria-checked="true"|aria-checked="true"[^>]*role="switch"/);
  });
  it("Select and Radio take options as strings, { value, label }, or an expression", () => {
    const out = html(
      pageOf({ langs: ["en", "fr"], pick: "y" }, [
        el("Radio", { bind: "pick", label: "R", options: ["x", { value: "y", label: "Why" }] }),
        el("Radio", { bind: "pick", label: "F", options: "langs" }),
        el("Select", { bind: "pick", label: "S", options: [{ value: "q", label: "Cue" }] }),
      ])
    );
    // a closed Select draws no option list, so only its label and trigger show here
    for (const text of ["Why", "en", "fr", "S:"]) expect(out, text).toContain(text);
    expect(out).toContain('role="combobox"');
  });
  it("a Select leaves out an option whose value is empty (an engine's \"No prompt\" entry), which a dropdown cannot hold", () => {
    expect(selectOptions(["", "voices/a.npz", { value: "", label: "None" }, { value: "b", label: "Bee" }])).toEqual([
      { label: "voices/a.npz", value: "voices/a.npz" },
      { label: "Bee", value: "b" },
    ]);
    // Radio keeps what it is given
    expect(normalizeOptions([""])).toEqual([{ label: "", value: "" }]);
  });
  it("normalizeOptions reads every form", () => {
    expect(normalizeOptions(["a", 2, { value: "b", label: "Bee" }, { value: 3 }, null, {}])).toEqual([
      { label: "a", value: "a" },
      { label: "2", value: "2" },
      { label: "Bee", value: "b" },
      { label: "3", value: "3" },
    ]);
    expect(normalizeOptions("not a list")).toEqual([]);
  });
  it("SeedInput shows the seed and its randomize switch", () => {
    const out = html(pageOf({ seed: 42, use_random_seed: false }, [el("SeedInput", { bind: "seed" })]));
    expect(out).toContain('value="42"');
    expect(out).toContain("Randomize");
  });
  it("a Button draws its children as the label", () => {
    expect(html(pageOf({ n: 2 }, [el("Button", { onClick: "host:state.reset" }, ["Go {{n}}"])]))).toContain("Go 2");
  });
});

describe("slider orientation and decimals, icons, card description", () => {
  it("a vertical Slider is drawn vertically with the decimals the page asks for", () => {
    const v = html(pageOf({ t: 0.5 }, [el("Slider", { bind: "t", label: "T", min: 0, max: 2, step: 0.05, decimals: 2, orientation: "vertical" })]));
    expect(v).toContain('data-orientation="vertical"');
    expect(v).toContain("2.00");
    const h = html(pageOf({ t: 0.5 }, [el("Slider", { bind: "t", label: "T", min: 0, max: 2, step: 0.05 })]));
    expect(h).toContain('data-orientation="horizontal"');
    expect(h).toContain("2.00"); // decimals come from the step when the page gives none
    expect(html(pageOf({ t: 5 }, [el("Slider", { bind: "t", label: "T", min: 0, max: 10, step: 1 })]))).toContain(">10<");
  });
  it("Card shows its description under the title", () => {
    const out = html(pageOf({ n: 3 }, [el("Card", { title: "Title", description: "About {{n}}" }, ["body"])]));
    expect(out).toContain("Title");
    expect(out).toContain("About 3");
  });
  it("Radio options, Toggle and Button draw a known icon and ignore an unknown one", () => {
    const out = html(
      pageOf({ d: "cpu", on: true }, [
        el("Radio", { bind: "d", label: "D", options: [{ value: "cpu", label: "CPU", icon: "microchip" }, { value: "x", label: "NoIcon", icon: "no-such-icon" }] }),
        el("Toggle", { bind: "on", label: "T", icon: "package-check" }),
        el("Button", { onClick: "host:state.reset", icon: "server-off", title: "Unload Model" }),
      ])
    );
    expect(out).toContain("lucide-microchip");
    expect(out).toContain("lucide-package-check");
    expect(out).toContain("lucide-server-off");
    expect(out).toContain("NoIcon");
    expect(out).not.toContain("no-such-icon");
  });
  it("the preset and prompt icons are known", () => {
    const out = html(
      pageOf({ p: "a" }, [
        el("Radio", { bind: "p", label: "P", options: ["minus", "activity", "audio-waveform", "audio-lines"].map((i) => ({ value: i, label: i, icon: i })) }),
        el("Button", { onClick: "host:state.reset", icon: "wrap-text", children: undefined }, ["Split"]),
      ])
    );
    for (const n of ["minus", "activity", "audio-waveform", "audio-lines", "wrap-text"]) expect(out).toContain(`lucide-${n}`);
  });
  it("FileInput with accept is an upload of any file (a tokenizer), and without it the audio input", () => {
    const upload = html(pageOf({ tok: "" }, [el("FileInput", { bind: "tok", label: "Tokenizer", accept: ".json" })]));
    expect(upload).toContain("Tokenizer");
    expect(upload).toContain("Click to upload");
    expect(upload).toContain("JSON");
    expect(html(pageOf({ a: null }, [el("FileInput", { bind: "a", label: "Reference" })]))).not.toContain("JSON");
    expect(dropAccept(".json, .txt, nonsense, .exe")).toEqual({ "application/json": [".json"], "text/plain": [".txt"], "application/octet-stream": [".exe"] });
    expect(dropAccept("")).toEqual({});
  });
  it("an icon-only Button has its title as tooltip and accessible name", () => {
    const out = html(pageOf({}, [el("Button", { onClick: "host:state.reset", icon: "server-off", title: "Unload Model" })]));
    expect(out).toContain('title="Unload Model"');
    expect(out).toContain('aria-label="Unload Model"');
  });
});

describe("display and containers", () => {
  it("Text prints the value of its expression", () => {
    expect(html(pageOf({ items: ["a", "b"] }, [el("Text", { value: "str(len(items)) + ' items'" })]))).toContain("2 items");
  });
  it("Markdown drops raw html, off-origin links and images, and keeps the rest", () => {
    const md = "**bold** <script>alert(1)</script> [out](https://evil.example/x) [in](/ok) ![img](https://evil.example/i.png) ![own](/i.png)";
    const out = html(pageOf({}, [el("Markdown", { value: md })]));
    expect(out).toContain("<strong>bold</strong>");
    expect(out).not.toContain("<script");
    expect(out).not.toContain("evil.example");
    expect(out).toContain('href="/ok"');
    expect(out).toContain('src="/i.png"');
  });
  it("Markdown styles its headings and paragraphs (the page's CSS resets them) and keeps a single line break", () => {
    const out = html(pageOf({}, [el("Markdown", { value: "# MMS\nFirst line.\nSecond line.\n\nNext paragraph." })]));
    expect(out).toContain("<h1>MMS</h1>");
    expect(out).toContain("<p>First line.\nSecond line.</p>"); // one paragraph, the break kept in its text
    for (const c of ["[&amp;_h1]:text-lg", "[&amp;_h1]:font-bold", "[&amp;_p]:my-2", "[&amp;_p]:whitespace-pre-line"]) expect(out).toContain(c);
  });
  it("Image draws a same-origin source only", () => {
    expect(html(pageOf({}, [el("Image", { src: "/logo.png", alt: "Logo" })]))).toContain('src="/logo.png"');
    expect(compile({ type: "EnginePage", props: { id: "t", title: "T", state: {} }, children: [el("Image", { src: "https://evil.example/x.png" })] }, { trust: "trusted" }).ok).toBe(false);
  });
  it("Group, Accordion and Card show their title and children", () => {
    const out = html(pageOf({}, [el("Group", { title: "G" }, ["in-group"]), el("Accordion", { title: "A", open: true }, ["in-acc"]), el("Card", { title: "C" }, ["in-card"]), el("Separator")]));
    for (const t of ["G", "in-group", "A", "in-acc", "C", "in-card"]) expect(out, t).toContain(t);
    expect(out).toContain("<details open");
  });
  it("Tabs shows the first tab, or the one the bound field names", () => {
    const tabs = el("Tabs", { bind: "tab" }, [el("Tab", { id: "one", label: "One" }, ["FIRST-TAB"]), el("Tab", { id: "two", label: "Two" }, ["SECOND-TAB"])]);
    expect(html(pageOf({ tab: "one" }, [tabs]))).toContain("FIRST-TAB");
    expect(html(pageOf({ tab: "one" }, [tabs]))).not.toContain("SECOND-TAB");
    expect(html(pageOf({ tab: "two" }, [tabs]))).toContain("SECOND-TAB");
    expect(html(pageOf({ tab: "zzz" }, [tabs]))).toContain("FIRST-TAB");
  });
  it("host components that need the page's runtime draw: AudioOutput, History, HyperParameters", () => {
    const out = html(pageOf({ text: "x", seed: 1 }, [el("AudioOutput", { label: "Out" }), el("History", { filter: [] }), el("HyperParameters")]));
    for (const t of ["Out", "History", "Generation Controls"]) expect(out, t).toContain(t);
  });
});

describe("every tag of the vocabulary has a renderer", () => {
  it("draws something, or deliberately nothing, for each", () => {
    // each of these is drawn through a tag component, or is a container read by its parent
    const drawn = [
      "Show", "For", "Match", "Slider", "NumberInput", "TextInput", "TextArea", "Select", "Radio", "Toggle", "SeedInput", "FileInput",
      "Button", "Text", "Markdown", "Image", "AudioOutput", "History", "HyperParameters", "Card", "Group", "Accordion", "Tabs", "Separator",
    ];
    const readByParent = ["Case", "Default", "Tab"];
    const hoisted = ["Data", "EnginePage"];
    const html = new Set(Object.entries(VOCABULARY).filter(([, s]) => s.group === "html").map(([t]) => t));
    const known = new Set([...drawn, ...readByParent, ...hoisted, ...html]);
    for (const t of Object.keys(VOCABULARY)) expect(known.has(t), `${t} has no renderer`).toBe(true);
  });
});

describe("the demo page", () => {
  const out = html(demo);
  it("passes the check", () => {
    expect(checkPageJson(demo, { trust: "trusted", hostCapabilities: HOST_CAPABILITIES }).ok).toBe(true);
  });
  it("draws its first paint from the declared state", () => {
    expect(out).toContain("Simple mode: nothing to configure.");
    expect(out).toContain("Advanced options appear when the toggle is on");
    expect(out).toContain("Grace (selected)");
    expect(out).toContain("1. Ada");
    expect(out).toContain("no answer yet");
    expect(out).toContain("<strong>JSON</strong>");
  });
  it("has no unknown tag and no failed component", () => {
    for (const bad of ["Unknown component", "failed:", "page-rejected"]) expect(out).not.toContain(bad);
  });
});

describe("the Chatterbox page", () => {
  const out = html(chatterbox);
  it("passes the check", () => {
    const r = checkPageJson(chatterbox, { trust: "trusted", hostCapabilities: HOST_CAPABILITIES });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    expect(r.page?.calls.ext).toEqual(["generate", "unload_model"]); // generate comes from <HyperParameters>
    expect(r.page?.calls.host).toEqual([]);
  });
  it("draws every part of the built-in page, with its defaults", () => {
    for (const text of [
      "Text Input", "Voice Parameters", "Reference Audio", "Exaggeration", "CFG Weight/Pace", "Temperature", "Generated Audio", "Model", "Language", "Device",
      "Dtype", "CPU Offloading", "Chunking", "Split prompt into chunks", "Halve First Chunk size", "Desired Length", "Max Length",
      "Advanced Settings", "Initial Forward Pass Backend", "Generate Token Backend", "Max New Tokens", "Max Cache Length", "Seed:", "Generation Controls", "History",
      "Unload Model", "Chatterbox is an expressive text-to-speech model",
    ]) {
      expect(out, text).toContain(text);
    }
  });
  it("has no unknown tag, failure or rejection", () => {
    for (const bad of ["Unknown component", "failed:", "page-rejected"]) expect(out).not.toContain(bad);
  });
  it("is pure data: it survives a JSON round trip", () => {
    expect(JSON.parse(JSON.stringify(chatterbox))).toEqual(chatterbox);
  });
});

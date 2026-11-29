import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SchemaView } from "./SchemaView";
import { registerTag, tagNames } from "./registry";
import type { SchemaDoc, SchemaNode } from "./types";
import chatterboxJson from "./pages/chatterbox.json";

import demoJson from "./pages/demo.json";

const chatterbox = chatterboxJson as unknown as SchemaDoc;
const demo = demoJson as unknown as SchemaDoc;

// The server render shows the first paint of a page: the state is the page's defaults.
const page = (defaults: Record<string, unknown>, children: SchemaNode[], extra: Record<string, unknown> = {}): SchemaDoc => ({
  schema: 1,
  page: { type: "EnginePage", props: { id: "t", defaults: defaults as any, ...extra } as any, children },
});
const html = (doc: SchemaDoc) => renderToStaticMarkup(<SchemaView doc={doc} />);
const el = (type: string, props: Record<string, any> = {}, children: SchemaNode[] = []): SchemaNode => ({ type, props, children });

describe("text and layout", () => {
  it("fills {expression} holes in text and in props", () => {
    const out = html(page({ name: "Ada", n: 3 }, [el("div", { className: "box-{n}" }, ["Hello {name}, {n + 1} items"])]));
    expect(out).toContain("Hello Ada, 4 items");
    expect(out).toContain('class="box-3"');
  });
  it("lets html tags take className, title and id only", () => {
    const out = html(page({}, [el("div", { className: "a", onClick: "alert(1)", style: "x" } as any, ["x"])]));
    expect(out).toContain('class="a"');
    expect(out).not.toContain("alert");
    expect(out).not.toContain("style");
  });
  it("draws a placeholder for a tag it does not know, and keeps going", () => {
    const out = html(page({}, [el("Nope"), el("p", {}, ["after"])]));
    expect(out).toContain("Unknown component &lt;Nope&gt;");
    expect(out).toContain("<p>after</p>");
  });
  it("refuses a page of another schema version", () => {
    expect(html({ schema: 2, page: "x" } as any)).toContain("not version 1");
  });
});

describe("control flow", () => {
  it("<Show> picks its branch by the state, with <Else>", () => {
    const children = [el("Show", { when: "model == 'v2' && !chunked" }, ["yes", el("Else"), "no"])];
    expect(html(page({ model: "v2", chunked: false }, children))).toContain("yes");
    expect(html(page({ model: "v2", chunked: false }, children))).not.toContain("no<");
    const off = html(page({ model: "v1", chunked: false }, children));
    expect(off).toContain("no");
    expect(off).not.toContain("yes");
  });
  it("<For> repeats its children with the loop variable and $index", () => {
    const out = html(page({ items: ["a", "b", "c"] }, [el("ul", {}, [el("For", { each: "items", as: "x" }, [el("li", {}, ["{$index}:{x}"])])])]));
    expect(out).toContain("<li>0:a</li><li>1:b</li><li>2:c</li>");
  });
  it("<For> nests, and an inner variable does not leak out", () => {
    const out = html(
      page({ rows: [[1, 2], [3]] }, [el("For", { each: "rows", as: "r" }, [el("For", { each: "r", as: "c" }, [el("span", {}, ["{c}"])]), el("hr")])])
    );
    expect(out).toContain("<span>1</span><span>2</span><hr/><span>3</span><hr/>");
  });
  it("<For> over something that is not a list draws nothing", () => {
    expect(html(page({ n: 3 }, [el("For", { each: "n" }, ["x"]), el("For", { each: "nope" }, ["y"])]))).not.toMatch(/[xy]</);
  });
  it("<Match> shows the <Case> that is, else the <Default>", () => {
    const m = (v: string) => html(page({ mode: v }, [el("Match", { on: "mode" }, [el("Case", { is: "a" }, ["is-a"]), el("Case", { is: "b" }, ["is-b"]), el("Default", {}, ["other"])])]));
    expect(m("a")).toContain("is-a");
    expect(m("b")).toContain("is-b");
    expect(m("zzz")).toContain("other");
    expect(m("zzz")).not.toContain("is-a");
  });
});

describe("inputs", () => {
  it("a Slider shows the state's value, falls back to min, and is bound by name", () => {
    const s = el("Slider", { bind: "t", label: "Temp", min: 0, max: 2, step: 0.1, decimals: 1 });
    expect(html(page({ t: 1.5 }, [s]))).toContain('value="1.5"');
    expect(html(page({}, [s]))).toContain('value="0"');
    expect(html(page({ t: 1.5 }, [s]))).toContain('name="t"');
  });
  it("a TextArea and a Toggle read their bound keys, also nested ones", () => {
    const out = html(page({ text: "hello", opts: { on: true } }, [el("TextArea", { bind: "text", label: "T" }), el("Toggle", { bind: "opts.on", label: "On" })]));
    expect(out).toContain("hello");
    expect(out).toMatch(/role="switch"[^>]*aria-checked="true"|aria-checked="true"[^>]*role="switch"/);
  });
  it("options come from the prop, an object map, or <Option> children made by a <For>", () => {
    const out = html(
      page({ langs: ["en", "fr"] }, [
        el("Radio", { bind: "r", label: "R", options: ["x", { label: "Why", value: "y" }] }),
        el("Radio", { bind: "m", label: "M", options: { p: "Pee", q: "Cue" } }),
        el("Radio", { bind: "f", label: "F" }, [el("For", { each: "langs", as: "l" }, [el("Option", { value: "{l}", label: "Lang {l}" })])]),
      ])
    );
    for (const text of ["Why", "Pee", "Cue", "Lang en", "Lang fr"]) expect(out).toContain(text);
  });
  it("an input outside an EnginePage says so instead of failing", () => {
    expect(renderToStaticMarkup(<SchemaView doc={{ schema: 1, page: el("Slider", { bind: "x" }) }} />)).toContain("needs an EnginePage");
  });
});

describe("tags a host or add-on registers", () => {
  it("registerTag adds a tag with its props filled in", () => {
    registerTag("Shout", ({ props }) => <b>{String(props.text).toUpperCase()}</b>);
    expect(tagNames()).toContain("Shout");
    expect(html(page({ w: "hi" }, [el("Shout", { text: "{w}!" })]))).toContain("<b>HI!</b>");
  });
});

describe("the demo page", () => {
  const out = html(demo);
  it("draws its first paint from the defaults: the simple branch, the loop and its options", () => {
    expect(out).toContain("Simple mode: nothing to configure.");
    expect(out).toContain("Advanced options appear when the toggle is on");
    expect(out).toContain("Grace (selected)");
    expect(out).toContain("Ada");
    expect(out).toContain("no answer yet");
  });
  it("has no unknown tag, failure or missing page", () => {
    for (const bad of ["Unknown component", "failed:", "needs an EnginePage"]) expect(out).not.toContain(bad);
  });
});

describe("the Chatterbox page", () => {
  const out = html(chatterbox);
  it("draws every part of the built-in page, with its defaults", () => {
    for (const text of [
      "Text Input", "Voice Parameters", "Exaggeration", "CFG Weight/Pace", "Temperature", "Generated Audio", "Model", "Language", "Device",
      "Dtype", "CPU Offloading", "Chunking", "Split prompt into chunks", "Halve First Chunk size", "Desired Length", "Max Length",
      "Advanced Settings", "Initial Forward Pass Backend", "Generate Token Backend", "Max New Tokens", "Max Cache Length", "Seed:", "Generation Controls", "History",
      "Chatterbox is an expressive text-to-speech model",
    ]) {
      expect(out, text).toContain(text);
    }
  });
  it("has no unknown tag and no failed component", () => {
    expect(out).not.toContain("Unknown component");
    expect(out).not.toContain("failed:");
    expect(out).not.toContain("needs an EnginePage");
  });
  it("is pure data: it survives a JSON round trip", () => {
    expect(JSON.parse(JSON.stringify(chatterboxJson))).toEqual(chatterboxJson);
  });
  it("uses only tags the host knows", () => {
    const seen = new Set<string>();
    const walk = (n: SchemaNode) => {
      if (typeof n === "string") return;
      seen.add(n.type);
      n.children?.forEach(walk);
    };
    walk(chatterbox.page);
    const html5 = new Set(["div", "span", "p", "h1", "h2", "h3", "h4", "small", "strong", "em", "code", "ul", "ol", "li", "hr", "br", "section", "header", "footer", "pre"]);
    for (const t of seen) expect(html5.has(t) || tagNames().includes(t), t).toBe(true);
  });
});

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildPage } from "../bin/ui-json.mjs";
import { classProblem, checkPageJson, compile, isSafeUrl, serializePage, type CompileOptions } from "./compile";
import { Fragment, jsx } from "./jsx-runtime";
import type { Json, Node } from "./schema";

const here = path.dirname(fileURLToPath(import.meta.url));
const examples = path.resolve(here, "../examples");

const n = (type: string, props?: Record<string, unknown>, ...children: Array<Node | string>): Node => {
  const out: Node = { type };
  if (props) out.props = props as Record<string, Json>;
  if (children.length) out.children = children;
  return out;
};
const STATE = { text: "hi", temp: 0.5, on: true, model: "a", seed: 0, nested: { depth: { v: 1 } } };
const page = (children: Array<Node | string>, state: Record<string, unknown> = STATE, extra: Record<string, unknown> = {}) =>
  n("EnginePage", { id: "t", title: "T", state, ...extra }, ...children);
const errors = (root: Node, opts?: CompileOptions) => compile(root, opts).diagnostics.filter((d) => d.level === "error").map((d) => `${d.path}: ${d.message}`);
const expectError = (root: Node, match: RegExp, opts?: CompileOptions) => {
  const e = errors(root, opts);
  expect(e.length, `expected an error like ${match}, got none`).toBeGreaterThan(0);
  expect(e.join("\n")).toMatch(match);
};

describe("compile: a good page", () => {
  it("compiles a small page and lifts the header, data and calls", () => {
    const r = compile(
      page(
        [
          n("Data", { id: "voices", source: "ext:voices", deps: ["model"] }),
          n("Slider", { bind: "temp", min: 0, max: 1, step: 0.1, label: "Temp {{temp}}" }),
          n("Show", { when: "on && temp > 0.2" }, n("TextInput", { bind: "text" })),
          n("Select", { bind: "model", options: "$data.voices" }),
          n("Button", { onClick: ["ext:generate", { call: "host:history.add" }, "logic:after"] }, "Go"),
        ],
        STATE,
        { history: "t", output: "text" },
      ),
    );
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    const p = r.page!;
    expect(p.schema).toBe(1);
    expect(p.history).toBe("t");
    expect(p.output).toBe("text");
    expect(p.data).toEqual({ voices: { source: "ext:voices", deps: ["model"] } });
    expect(p.calls).toEqual({ ext: ["generate", "voices"], host: ["history.add"], logic: ["after"] });
    // <Data> is hoisted out of the tree
    expect(JSON.stringify(p.root)).not.toContain('"Data"');
    // a list of actions is one action with the rest after it
    const button = JSON.parse(JSON.stringify(p.root)).children.at(-1);
    expect(button.props.onClick).toEqual({ call: "ext:generate", then: [{ call: "host:history.add" }, { call: "logic:after" }] });
  });

  it("lists ext:generate for <HyperParameters>, whose Generate button calls it", () => {
    const without = compile(page([n("Text", { value: "text" })])).page!;
    expect(without.calls.ext).toEqual([]);
    const withTag = compile(page([n("div", undefined, n("HyperParameters"))])).page!;
    expect(withTag.calls.ext).toEqual(["generate"]);
    // listed once even when the page calls it too, and it survives the host-side re-check
    const both = compile(page([n("HyperParameters"), n("Button", { onClick: "ext:generate" }, "Go"), n("Button", { onClick: "ext:unload_model" }, "U")])).page!;
    expect(both.calls.ext).toEqual(["generate", "unload_model"]);
    expect(checkPageJson(JSON.parse(serializePage(both))).page!.calls.ext).toEqual(["generate", "unload_model"]);
  });

  it("scopes loop variables to the loop", () => {
    const ok = n("For", { each: "[1, 2]", as: "x", index: "i" }, n("Text", { value: "x + i" }), "{{x}}");
    expect(errors(page([ok]))).toEqual([]);
    expectError(page([ok, n("Text", { value: "x" })]), /unknown name 'x'/);
    expectError(page([n("For", { each: "[1]", as: "x" }, n("Slider", { bind: "x", min: 0, max: 1 }))]), /loop variable/);
  });

  it("accepts Match with Case and Default", () => {
    const m = n("Match", { value: "model" }, n("Case", { is: "'a'" }, "A"), n("Default", undefined, "other"));
    expect(errors(page([m]))).toEqual([]);
  });

  it("is stable: compiling the JSON it wrote gives the same page", () => {
    const first = compile(page([n("Data", { id: "d", source: "ext:d" }), n("Text", { value: "len($data.d)" })])).page!;
    const again = checkPageJson(JSON.parse(serializePage(first)));
    expect(again.ok).toBe(true);
    expect(again.page).toEqual(first);
  });
});

describe("compile: what it refuses", () => {
  it("needs <EnginePage> at the root, once", () => {
    expectError(n("div"), /root must be <EnginePage>/);
    expectError(page([n("EnginePage", { id: "x", title: "x" })]), /only be the root/);
  });

  it("rejects unknown elements, props and missing required props", () => {
    expectError(page([n("script")]), /unknown element <script>/);
    expectError(page([n("iframe", { src: "/x" })]), /unknown element <iframe>/);
    expectError(page([n("div", { style: "x" })]), /unknown prop 'style'/);
    expectError(page([n("div", { dangerouslySetInnerHTML: { __html: "x" } })]), /unknown prop/);
    expectError(page([n("div", { onclick: "alert(1)" })]), /unknown prop/);
    expectError(page([n("Slider", { bind: "temp", min: 0 })]), /needs 'max'/);
    expectError(page([n("Slider", { min: 0, max: 1 })]), /needs 'bind'/);
    expectError(page([n("Text", { value: "text" }, "child")]), /takes no children/);
  });

  it("checks header props", () => {
    expectError(n("EnginePage", { title: "T" }), /id must be/);
    expectError(n("EnginePage", { id: "t" }), /title is required/);
    expectError(page([], { "bad name": 1 }), /cannot be a state field name/);
    expectError(page([], { __proto__x: 1, $x: 2 }), /cannot be a state field name/);
    expectError(page([], { ...STATE }, { output: "nope" }), /output must name a declared state field/);
    expectError(page([], STATE, { extra: 1 }), /unknown prop 'extra'/);
    expectError(page([], { f: (() => 1) as unknown as Json }), /function/);
  });

  it("checks bind against declared state and what the input can show", () => {
    expectError(page([n("TextInput", { bind: "nope" })]), /not declared/);
    expectError(page([n("Slider", { bind: "text", min: 0, max: 1 })]), /needs a number/);
    expectError(page([n("Toggle", { bind: "temp" })]), /needs true or false/);
    // an empty number box is a number input that starts as null; a slider has no such state
    expect(errors(page([n("NumberInput", { bind: "empty" })], { ...STATE, empty: null }))).toEqual([]);
    expectError(page([n("Slider", { bind: "empty", min: 0, max: 1 })], { ...STATE, empty: null }), /needs a number/);
    expectError(page([n("TextInput", { bind: "on" })]), /needs text/);
    expectError(page([n("TextInput", { bind: "a b" })]), /must name a state field/);
    expectError(page([n("TextInput", { bind: "__proto__" })]), /must name a state field|not declared|not allowed/);
    expect(errors(page([n("NumberInput", { bind: "nested.depth.v" })]))).toEqual([]);
    expectError(page([n("Slider", { bind: "temp", min: 2, max: 1 })]), /min is bigger/);
    expectError(page([n("Slider", { bind: "temp", min: 0, max: 1, step: 0 })]), /step must be above 0/);
  });

  it("checks expressions and templates", () => {
    expectError(page([n("Show", { when: "nope" })]), /unknown name 'nope'/);
    expectError(page([n("Show", { when: "temp >" })]), /unexpected end/);
    expectError(page([n("Show", { when: "eval('1')" })]), /unknown function/);
    expectError(page([n("Show", { when: "constructor.constructor('x')()" })]), /unknown name 'constructor'|unexpected/);
    expectError(page([n("Show", { when: "$data.x" })]), /no <Data id="x">/);
    expectError(page([n("Show", { when: 1 })]), /must be an expression string/);
    expectError(page([n("Card", { title: "{{ nope }}" })]), /unknown name 'nope'/);
    expectError(page(["hello {{ nope }}"]), /unknown name 'nope'/);
    expectError(page([n("p", undefined, "{{ 1 + }}")]), /unexpected/);
    expectError(page([n("Show", { when: "1" + "+1".repeat(600) })]), /longer/);
  });

  it("checks calls", () => {
    expectError(page([n("Button", { onClick: "generate" })]), /not a call/);
    expectError(page([n("Button", { onClick: "http://evil/x" })]), /not a call/);
    expectError(page([n("Button", { onClick: "js:alert(1)" })]), /not a call/);
    expectError(page([n("Button", { onClick: { call: "ext:x", extra: 1 } })]), /unknown action key/);
    expectError(page([n("Button", { onClick: { call: "ext:x", args: { a: "nope" } } })]), /unknown name 'nope'/);
    expectError(page([n("Button", { onClick: [] })]), /empty list/);
    expectError(page([n("Data", { id: "d", source: "logic:x" })]), /'logic:' is not allowed here/);
    expectError(page([n("Button", { onClick: "host:files.delete" })]), /no capability 'files.delete'/, { hostCapabilities: ["history.add"] });
    expect(errors(page([n("Button", { onClick: "host:history.add" })]), { hostCapabilities: ["history.add"] })).toEqual([]);
  });

  it("checks <Data>", () => {
    expectError(page([n("Data", { id: "d", source: "ext:a" }), n("Data", { id: "d", source: "ext:b" })]), /appears twice/);
    expectError(page([n("Data", { id: "d", source: "ext:a", deps: ["nope"] })]), /deps must be/);
    expectError(page([n("For", { each: "[1]", as: "x" }, n("Data", { id: "d", source: "ext:a" }))]), /cannot sit inside <For>/);
    expectError(page([n("Data", { id: "$data", source: "ext:a" })]), /id must be a plain name/);
    expectError(page([n("Data", { source: "ext:a" })]), /id must be a plain name/);
  });

  it("checks structure", () => {
    expectError(page([n("Case", { is: "1" })]), /only goes directly inside <Match>/);
    expectError(page([n("Match", { value: "1" }, "text")]), /not text/);
    expectError(page([n("Match", { value: "1" }, n("div"))]), /only holds <Case> and <Default>/);
    expectError(page([n("Match", { value: "1" }, n("Default"), n("Default"))]), /only one <Default>/);
    expectError(page([n("Tabs", {}, n("Tab", { id: "a", label: "A" }), n("Tab", { id: "a", label: "B" }))]), /appears twice/);
    expectError(page([n("Tab", { id: "a", label: "A" })]), /only goes directly inside <Tabs>/);
    expectError(page([n("For", { each: "[1]", as: "x", index: "x" })]), /different names/);
  });

  it("keeps URLs on this origin", () => {
    for (const bad of ["http://evil.example/a.png", "https://evil.example/a.png", "//evil.example/a.png", "javascript:alert(1)", "data:text/html;base64,AAAA", "file:///c:/x", "\\\\host\\x", "x.png", "/a\\b"]) {
      expectError(page([n("Image", { src: bad })]), /this origin/);
    }
    expectError(page([n("Image", { src: "{{ text }}.png" })]), /must start with a single '\/'/);
    expectError(page([n("Image", { src: "//{{ text }}" })]), /must start with a single '\/'/);
    expect(errors(page([n("Image", { src: "/file-input-cache/{{ text }}.png", alt: "x" })]))).toEqual([]);
    expect(errors(page([n("Image", { src: "data:image/png;base64,iVBORw0KGgo=" })]))).toEqual([]);
  });

  it("keeps classes from loading things or covering the host", () => {
    for (const bad of ["bg-[url(https://evil/x.png)]", "bg-[image-set(x)]", "content-['@import']", "[background:url(//x)]"]) {
      expectError(page([n("div", { className: bad })]), /loads something|longer/);
    }
    expectError(page([n("div", { className: "fixed inset-0" })]), /pins an element/);
    expectError(page([n("div", { className: "md:fixed" })]), /pins an element/);
    expectError(page([n("div", { className: "z-50" })]), /stacking order/);
    expectError(page([n("div", { className: "hover:-z-10" })]), /stacking order/);
    expectError(page([n("div", { className: "a {{ text }}" })]), /static/);
    expect(errors(page([n("div", { className: "fixed z-50 grid grid-cols-2 gap-4 w-[20rem]" })]), { trust: "trusted" })).toEqual([]);
    expect(errors(page([n("div", { className: "flex w-[20rem] gap-4 hover:bg-accent" })]))).toEqual([]);
    expect(classProblem("bg-[url(x)]", "trusted")).toMatch(/loads something/);
    expect(classProblem("a ".repeat(600), "trusted")).toMatch(/longer/);
  });

  it("limits size", () => {
    const many = Array.from({ length: 5100 }, () => n("br"));
    expectError(page(many), /more than 5000 nodes/);
    let deep: Node = n("br");
    for (let i = 0; i < 60; i++) deep = n("div", undefined, deep);
    expectError(page([deep]), /nested deeper than 50/);
    expectError(page([n("p", undefined, "x".repeat(300_000))]), /bytes; the limit/);
  });

  it("refuses prototype-poisoning keys in state and options", () => {
    const poisoned = JSON.parse('{"a": {"__proto__": {"x": 1}}}');
    expectError(page([], poisoned), /not allowed/);
  });

  it("validates options", () => {
    expect(errors(page([n("Select", { bind: "model", options: ["a", { value: "b", label: "B" }, { value: 3 }] })]))).toEqual([]);
    expectError(page([n("Select", { bind: "model", options: [1, 2] })]), /an option is a string/);
    expectError(page([n("Select", { bind: "model", options: [{ label: "x" }] })]), /an option is a string/);
    expectError(page([n("Select", { bind: "model", options: { a: 1 } })]), /array of strings/);
  });

  it("validates enums, booleans and numbers", () => {
    expectError(page([n("Button", { onClick: "ext:x", variant: "huge" })]), /must be one of/);
    expectError(page([n("Accordion", { title: "t", open: "yes" })]), /true or false/);
    expectError(page([n("TextArea", { bind: "text", rows: "3" })]), /must be a number/);
    expectError(page([n("History", { filter: "x" })]), /array of names/);
  });
});

describe("checkPageJson", () => {
  const good = () => JSON.parse(serializePage(compile(page([n("Text", { value: "text" })])).page!));

  it("accepts a page the compiler wrote", () => {
    expect(checkPageJson(good()).ok).toBe(true);
  });

  it("catches a page edited by hand into something unsafe", () => {
    const j = good();
    j.root.children[0].props.value = "constructor";
    expect(checkPageJson(j).ok).toBe(false);
    const k = good();
    k.root.children.push({ type: "script", children: ["alert(1)"] });
    expect(checkPageJson(k).ok).toBe(false);
    const l = good();
    l.schema = 2;
    expect(checkPageJson(l).ok).toBe(false);
    expect(checkPageJson("nope").ok).toBe(false);
    expect(checkPageJson(null).ok).toBe(false);
  });
});

describe("isSafeUrl", () => {
  it("allows a same-origin path and a small inline image only", () => {
    expect(isSafeUrl("/a/b.png")).toBe(true);
    expect(isSafeUrl("/")).toBe(true);
    expect(isSafeUrl("data:image/webp;base64,AAAA")).toBe(true);
    for (const bad of ["", "a.png", "//x", "http://x", "javascript:1", "data:image/svg+xml;base64,AAAA", "/a\nb", "/a\\b", "data:image/png,AAAA"]) {
      expect(isSafeUrl(bad), bad).toBe(false);
    }
  });
});

describe("jsx runtime", () => {
  it("builds nodes, merges text, drops empties, splices fragments", () => {
    const node = jsx("div", {
      className: "x",
      missing: undefined,
      children: ["a", 1, false, null, [jsx("br", null), "b"], Fragment({ children: ["c", jsx("hr", null)] }), "d"],
    });
    expect(node).toEqual({
      type: "div",
      props: { className: "x" },
      children: ["a1", { type: "br" }, "bc", { type: "hr" }, "d"],
    });
  });

  it("calls function components with children", () => {
    const Comp = (p: { children?: unknown; title: string }) => jsx("section", { children: [p.title, p.children] });
    expect(jsx(Comp, { title: "T", children: "kid" })).toEqual({ type: "section", children: ["Tkid"] });
  });

  it("refuses children that are not nodes or text", () => {
    expect(() => jsx("div", { children: { a: 1 } })).toThrow(/node or text/);
    expect(() => jsx("div", { children: () => 1 })).toThrow(/node or text/);
  });
});

describe("the example pages", () => {
  for (const name of ["tortoise", "audiocpp-tts"]) {
    it(`${name}.tsx builds with no diagnostics to the committed ${name}.json`, async () => {
      const r = await buildPage(path.join(examples, `${name}.tsx`));
      expect(r.diagnostics, JSON.stringify(r.diagnostics)).toEqual([]);
      expect(r.ok).toBe(true);
      const committed = JSON.parse(fs.readFileSync(path.join(examples, `${name}.json`), "utf8"));
      expect(r.page).toEqual(committed);
    });

    it(`${name}.json passes the host-side check`, () => {
      const committed = JSON.parse(fs.readFileSync(path.join(examples, `${name}.json`), "utf8"));
      const r = checkPageJson(committed);
      expect(r.diagnostics).toEqual([]);
    });
  }

  it("the UI-only page asks only for host capabilities", () => {
    const j = JSON.parse(fs.readFileSync(path.join(examples, "audiocpp-tts.json"), "utf8"));
    expect(j.calls.ext).toEqual([]);
    expect(j.calls.logic).toEqual([]);
    expect(j.calls.host.length).toBeGreaterThan(0);
  });
});

describe("compile: slider display, icons, card description", () => {
  it("accepts slider orientation and decimals, and checks them", () => {
    const sl = (props: Record<string, unknown>) => page([n("Slider", { bind: "temp", min: 0, max: 1, ...props })]);
    expect(errors(sl({ orientation: "vertical", decimals: 0 }))).toEqual([]);
    expect(errors(sl({ orientation: "horizontal", decimals: 6 }))).toEqual([]);
    expectError(sl({ orientation: "diagonal" }), /must be one of horizontal, vertical/);
    expectError(sl({ decimals: 7 }), /between 0 and 6/);
    expectError(sl({ decimals: -1 }), /between 0 and 6/);
    expectError(sl({ decimals: 1.5 }), /whole number/);
    expectError(sl({ decimals: "2" }), /must be a number/);
  });

  it("accepts lucide-style icon names on Button and Toggle, checks only the shape", () => {
    expect(errors(page([n("Button", { onClick: "ext:x", icon: "server-off", title: "Unload {{model}}" })]))).toEqual([]);
    expect(errors(page([n("Toggle", { bind: "on", icon: "brain-cog" })]))).toEqual([]);
    for (const bad of ["Cpu", "a_b", "", "x".repeat(33), "cpu icon", "../x", 3]) {
      expectError(page([n("Button", { onClick: "ext:x", icon: bad })]), /lucide icon name/);
      expectError(page([n("Toggle", { bind: "on", icon: bad })]), /lucide icon name/);
    }
    // the host owns the list of names: an unknown but well-formed one compiles
    expect(errors(page([n("Button", { onClick: "ext:x", icon: "not-a-real-icon" })]))).toEqual([]);
  });

  it("allows an icon-only button, and checks the tooltip template", () => {
    expect(errors(page([n("Button", { onClick: "ext:x", icon: "x", title: "Close" })]))).toEqual([]);
    expectError(page([n("Button", { onClick: "ext:x", icon: "x", title: "{{ nope }}" })]), /unknown name 'nope'/);
  });

  it("accepts an icon on option objects and refuses a bad one or an extra key", () => {
    const opts = (options: unknown) => page([n("Select", { bind: "model", options })]);
    expect(errors(opts(["a", { value: "b", label: "B", icon: "cpu" }, { value: 3, icon: "server-off" }]))).toEqual([]);
    expect(errors(page([n("Radio", { bind: "model", options: [{ value: "a", icon: "cpu" }] })]))).toEqual([]);
    expectError(opts([{ value: "a", icon: "CPU" }]), /an option is a string/);
    expectError(opts([{ value: "a", icon: 4 }]), /an option is a string/);
    expectError(opts([{ value: "a", onClick: "x" }]), /an option is a string/);
  });

  it("accepts a card description as a template", () => {
    expect(errors(page([n("Card", { title: "T", description: "Model {{model}}" })]))).toEqual([]);
    expectError(page([n("Card", { description: "{{ nope }}" })]), /unknown name 'nope'/);
    expectError(page([n("Card", { description: 5 })]), /must be a string/);
    expectError(page([n("Group", { description: "x" })]), /unknown prop 'description'/);
  });
});

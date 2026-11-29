import { describe, expect, it } from "vitest";
import { check, compile, evaluate, ExprError, interpolate } from "./expr";

const scope = {
  state: { model: "v2", temperature: 0.8, chunked: false, tags: ["a", "b"], voice: null, nested: { x: 1 } },
  data: { voices: [{ id: "v1", label: "One" }, { id: "v2", label: "Two" }] },
  vars: { v: { id: "v9", label: "Nine" }, $index: 3 },
  run: { generate: { pending: true } },
};
const ev = (s: string) => evaluate(s, scope);

describe("names and members", () => {
  it("reads the state by bare name or $state", () => {
    expect(ev("model")).toBe("v2");
    expect(ev("$state.model")).toBe("v2");
    expect(ev("nested.x")).toBe(1);
    expect(ev("nested['x']")).toBe(1);
  });
  it("reads $data, $run and loop variables; loop variables win", () => {
    expect(ev("$data.voices[1].label")).toBe("Two");
    expect(ev("$run.generate.pending")).toBe(true);
    expect(ev("v.label + '!' ")).toBe("Nine!");
    expect(ev("$index")).toBe(3);
    expect(evaluate("model", { ...scope, vars: { model: "loop" } })).toBe("loop");
  });
  it("is undefined for what is missing, never an error", () => {
    expect(ev("nope")).toBeUndefined();
    expect(ev("nope.deeper.still")).toBeUndefined();
    expect(ev("voice.id")).toBeUndefined();
    expect(ev("tags[9]")).toBeUndefined();
  });
  it("does not reach prototypes or methods", () => {
    expect(ev("$state.constructor")).toBeUndefined();
    expect(ev("model.constructor")).toBeUndefined();
    expect(ev("tags.constructor")).toBeUndefined();
    expect(ev("nested.__proto__")).toBeUndefined();
    expect(ev("toString")).toBeUndefined();
    expect(ev("tags.map")).toBeUndefined();
  });
  it("reads length of strings and arrays", () => {
    expect(ev("tags.length")).toBe(2);
    expect(ev("model.length")).toBe(2);
  });
});

describe("operators", () => {
  it("compares strictly", () => {
    expect(ev("model == 'v2'")).toBe(true);
    expect(ev("model != 'v2'")).toBe(false);
    expect(ev("temperature == '0.8'")).toBe(false);
  });
  it("combines with && || ! ?? and the ternary", () => {
    expect(ev("model == 'v2' && !chunked")).toBe(true);
    expect(ev("chunked || model == 'v1'")).toBe(false);
    expect(ev("voice ?? 'none'")).toBe("none");
    expect(ev("chunked ? 'a' : model == 'v2' ? 'b' : 'c'")).toBe("b");
  });
  it("short-circuits", () => {
    // the right side of && is not evaluated when the left is false: it would be an array index of a missing value
    expect(ev("chunked && nope.deep")).toBe(false);
    expect(ev("model == 'v2' || nope.deep")).toBe(true);
    expect(ev("chunked ? nope.deep : 'ok'")).toBe("ok");
  });
  it("does arithmetic and orders numbers and strings", () => {
    expect(ev("1 + 2 * 3")).toBe(7);
    expect(ev("(1 + 2) * 3")).toBe(9);
    expect(ev("-temperature")).toBe(-0.8);
    expect(ev("temperature >= 0.8 && temperature < 1")).toBe(true);
    expect(ev("'a' < 'b'")).toBe(true);
    expect(ev("1 / 0")).toBeUndefined();
    expect(ev("'x' + 1")).toBe("x1");
    expect(ev("1 + 'x' + 2")).toBe("1x2");
    expect(ev("tags + 1")).toBeUndefined();
  });
  it("tests membership with in", () => {
    expect(ev("'a' in tags")).toBe(true);
    expect(ev("'z' in tags")).toBe(false);
    expect(ev("'x' in nested")).toBe(true);
    expect(ev("'ode' in model")).toBe(false);
  });
});

describe("functions", () => {
  it("offers a fixed set", () => {
    expect(ev("len(tags)")).toBe(2);
    expect(ev("len($data.voices) > 1")).toBe(true);
    expect(ev("includes(tags, 'b')")).toBe(true);
    expect(ev("upper(model)")).toBe("V2");
    expect(ev("round(temperature * 3, 1)")).toBe(2.4);
    expect(ev("max(1, 5, 3)")).toBe(5);
    expect(ev("join(tags, '-')")).toBe("a-b");
    expect(ev("has(nested, 'x')")).toBe(true);
    expect(ev("has(nested, 'constructor')")).toBe(false);
  });
  it("refuses any other name at compile time", () => {
    for (const s of ["eval('1')", "fetch('/x')", "constructor('x')", "toString()", "tags.map(1)"]) {
      expect(check(s), s).toBeInstanceOf(ExprError);
    }
  });
});

describe("syntax errors", () => {
  it("are reported with a position", () => {
    for (const s of ["", "1 +", "(1", "a b", "'open", "a ? b", "1 @ 2", "a..b", "[1, ", "x = 1", "a => a", "`t`"]) {
      expect(check(s), s).toBeInstanceOf(ExprError);
    }
    expect(check("1 +")?.pos).toBe(3);
  });
  it("accepts every operator it lists", () => {
    for (const s of ["a ?? b", "!a", "-a", "a in b", "[a, 1]", "f", "(a)"]) {
      expect(check(s), s).toBeNull();
    }
  });
  it("limits length and nesting", () => {
    expect(check("1 + ".repeat(200) + "1")).toBeInstanceOf(ExprError);
    expect(check("(".repeat(60) + "1" + ")".repeat(60))).toBeInstanceOf(ExprError);
    expect(check("!".repeat(60) + "a")).toBeInstanceOf(ExprError);
  });
  it("evaluate gives undefined for a malformed expression", () => {
    expect(ev("1 +")).toBeUndefined();
  });
  it("caches compiled expressions", () => {
    expect(compile("model == 'v2'")).toBe(compile("model == 'v2'"));
  });
});

describe("interpolate", () => {
  it("returns plain text untouched", () => {
    expect(interpolate("hello", scope)).toBe("hello");
    expect(interpolate("a { b", scope)).toBe("a { b");
  });
  it("fills holes", () => {
    expect(interpolate("Voice {v.label} #{$index}", scope)).toBe("Voice Nine #3");
    expect(interpolate("{len(tags)} tags", scope)).toBe("2 tags");
    expect(interpolate("{voice}x", scope)).toBe("x");
  });
  it("gives the raw value for a single hole", () => {
    expect(interpolate("{temperature}", scope)).toBe(0.8);
    expect(interpolate("{tags}", scope)).toEqual(["a", "b"]);
    expect(interpolate("{chunked}", scope)).toBe(false);
  });
  it("handles quoted braces and nested braces in a hole", () => {
    expect(interpolate("{'}'}", scope)).toBe("}");
    expect(interpolate("{ model == 'v2' ? '{' : '' }", scope)).toBe("{");
  });
});

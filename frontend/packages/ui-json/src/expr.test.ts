import { describe, expect, it } from "vitest";
import { ExprError, checkExpr, evaluate, parseExpr, parseTemplate, renderTemplate, type Scope } from "./expr";

const scope = (state: string[] = [], data: string[] = [], locals: string[] = []): Scope => ({
  state: new Set(state),
  data: new Set(data),
  locals: new Set(locals),
});
const run = (src: string, ctx: Parameters<typeof evaluate>[1] = { state: {} }) => evaluate(parseExpr(src), ctx);

describe("parseExpr", () => {
  it("parses literals, lists and precedence", () => {
    expect(run("1 + 2 * 3")).toBe(7);
    expect(run("(1 + 2) * 3")).toBe(9);
    expect(run("-2 + 5")).toBe(3);
    expect(run("'a' + \"b\"")).toBe("ab");
    expect(run("[1, 2, 3]")).toEqual([1, 2, 3]);
    expect(run("1.5e1")).toBe(15);
    expect(run("'it\\'s'")).toBe("it's");
  });

  it("rejects what the language does not have", () => {
    for (const bad of ["a = 1", "a === 1", "a !== 1", "x.y()", "{a: 1}", "a;b", "`x`", "a &", "1 +", "", "f(", "a ? b", "1 2"]) {
      expect(() => parseExpr(bad), bad).toThrow(ExprError);
    }
  });

  it("limits length, depth and size", () => {
    expect(() => parseExpr("1" + "+1".repeat(600))).toThrow(/longer/);
    expect(() => parseExpr("(".repeat(60) + "1" + ")".repeat(60))).toThrow(/deeply/);
    expect(() => parseExpr("[" + "1,".repeat(450) + "1]".slice(0, 2))).toThrow(/too large|longer/);
  });

  it("reports where a mistake is", () => {
    expect.assertions(1);
    try {
      parseExpr("a + #");
    } catch (e) {
      expect((e as ExprError).pos).toBe(4);
    }
  });
});

describe("evaluate", () => {
  const ctx = { state: { n: 3, name: "Ada", flag: true, obj: { a: { b: 5 } }, list: [10, 20] }, data: { voices: ["x", "y"] } };

  it("reads state, data, nested values and indexes", () => {
    expect(run("n", ctx)).toBe(3);
    expect(run("$state.name", ctx)).toBe("Ada");
    expect(run("obj.a.b", ctx)).toBe(5);
    expect(run("obj['a'].b", ctx)).toBe(5);
    expect(run("list[1]", ctx)).toBe(20);
    expect(run("$data.voices[0]", ctx)).toBe("x");
    expect(run("list.length", ctx)).toBe(2);
    expect(run("name.length", ctx)).toBe(3);
  });

  it("gives null for anything missing, never throws", () => {
    expect(run("nope", ctx)).toBeNull();
    expect(run("obj.x.y.z", ctx)).toBeNull();
    expect(run("list[9]", ctx)).toBeNull();
    expect(run("n.foo", ctx)).toBeNull();
    expect(run("1 / 0", ctx)).toBeNull();
    expect(run("'a' + 1", ctx)).toBeNull();
    expect(run("-name", ctx)).toBeNull();
  });

  it("never reaches the prototype chain", () => {
    for (const src of ["obj.constructor", "obj['__proto__']", "obj.__proto__", "obj.toString", "name.constructor", "list.constructor", "obj.hasOwnProperty", "list.map", "$state.constructor"]) {
      expect(run(src, ctx), src).toBeNull();
    }
    expect(run("constructor", ctx)).toBeNull();
    expect(run("toString", ctx)).toBeNull();
  });

  it("has strict equality, comparisons and short-circuit logic", () => {
    expect(run("n == 3", ctx)).toBe(true);
    expect(run("n == '3'", ctx)).toBe(false);
    expect(run("nope == null", ctx)).toBe(true);
    expect(run("n != 4", ctx)).toBe(true);
    expect(run("n < 4 && n >= 3", ctx)).toBe(true);
    expect(run("'a' < 'b'", ctx)).toBe(true);
    expect(run("'a' < 1", ctx)).toBe(false);
    expect(run("nope ?? 'dflt'", ctx)).toBe("dflt");
    expect(run("0 ?? 'dflt'", ctx)).toBe(0);
    expect(run("flag ? 'y' : 'n'", ctx)).toBe("y");
    expect(run("!flag || n == 3", ctx)).toBe(true);
    expect(run("false && nope.deep", ctx)).toBe(false);
  });

  it("lets loop variables win over state", () => {
    expect(run("n", { ...ctx, locals: { n: 99 } })).toBe(99);
  });

  it("has the allowlisted functions and only those", () => {
    expect(run("len(list)", ctx)).toBe(2);
    expect(run("len(obj)", ctx)).toBe(1);
    expect(run("includes(list, 20)", ctx)).toBe(true);
    expect(run("includes(name, 'da')", ctx)).toBe(true);
    expect(run("upper(name) + lower('X')", ctx)).toBe("ADAx");
    expect(run("round(2.456, 2)", ctx)).toBe(2.46);
    expect(run("max(1, 5, 3) - min(4, 2)", ctx)).toBe(3);
    expect(run("coalesce(nope, null, 'z')", ctx)).toBe("z");
    expect(run("join(list, '-')", ctx)).toBe("10-20");
    expect(run("num('4.5') + num('x') ?? 0", ctx)).toBe(0);
    expect(run("num('4.5') + 1", ctx)).toBe(5.5);
    expect(run("str(n) + 'x'", ctx)).toBe("3x");
    expect(run("keys(obj)", ctx)).toEqual(["a"]);
    expect(run("toString(1)", ctx)).toBeNull();
  });
});

describe("checkExpr", () => {
  const check = (src: string, s: Scope) => checkExpr(parseExpr(src), s);

  it("accepts declared names, data ids, locals and logic", () => {
    const s = scope(["model", "temp"], ["voices"], ["item"]);
    expect(check("model == 'v2' && temp > 0.5", s)).toEqual([]);
    expect(check("$state.model", s)).toEqual([]);
    expect(check("len($data.voices) > item", s)).toEqual([]);
    expect(check("$logic.anything", s)).toEqual([]);
  });

  it("reports unknown names, data ids, $-names and functions", () => {
    const s = scope(["model"], ["voices"]);
    expect(check("modle", s)[0]).toMatch(/unknown name 'modle'/);
    expect(check("$state.modle", s)[0]).toMatch(/unknown state field/);
    expect(check("$data.speakers", s)[0]).toMatch(/no <Data id="speakers">/);
    expect(check("$env.x", s)[0]).toMatch(/unknown name \$env/);
    expect(check("$data", s)[0]).toMatch(/needs a name/);
    expect(check("eval('1')", s)[0]).toMatch(/unknown function eval\(\)/);
    expect(check("$data[model]", s)[0]).toMatch(/quoted name/);
  });

  it("records what an expression reads", () => {
    const refs = { state: new Set<string>(), data: new Set<string>(), logic: new Set<string>() };
    checkExpr(parseExpr("a + len($data.d) + $logic.l"), scope(["a"], ["d"]), refs);
    expect([...refs.state, ...refs.data, ...refs.logic]).toEqual(["a", "d", "l"]);
  });
});

describe("templates", () => {
  it("fills holes and prints null as nothing", () => {
    const parts = parseTemplate("Speed {{speed}}x, {{missing}}!");
    expect(renderTemplate(parts, { state: { speed: 1.5 } })).toBe("Speed 1.5x, !");
  });

  it("parses text without holes as one part", () => {
    expect(parseTemplate("plain")).toEqual(["plain"]);
  });

  it("complains about an unterminated hole and puts the position in the whole text", () => {
    expect(() => parseTemplate("a {{b")).toThrow(/without/);
    expect.assertions(2);
    try {
      parseTemplate("abc {{ 1 + }}");
    } catch (e) {
      expect((e as ExprError).pos).toBeGreaterThan(5);
    }
  });
});

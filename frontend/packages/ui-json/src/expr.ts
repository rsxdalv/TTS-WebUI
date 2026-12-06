/**
 * The expression language of pages: `when`, `each`, `value`, action args and
 * {{holes}} in text. It is small on purpose and never goes near `eval`:
 *
 *   literals   1  2.5  'text'  "text"  true  false  null  ['a', 'b']
 *   names      model            a state field (or a loop variable)
 *              $state.model     the same, spelled out
 *              $data.voices     a data source        $logic.presets  sandboxed logic
 *   access     a.b   a['b']   a[0]            (own properties only)
 *   operators  ! -  * / %  + -  < <= > >=  == !=  &&  ||  ??  c ? a : b
 *   calls      len(x) includes(list, v) ... (the allowlist FUNCTIONS, by name only)
 *
 * `==` is strict (there is no `===`). A missing value is null. Nothing assigns.
 */

import { LIMITS } from "./schema";

// ------------------------------------------------------------------- AST

export type Expr =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "null" }
  | { k: "list"; items: Expr[] }
  | { k: "id"; name: string }
  | { k: "member"; obj: Expr; prop: string }
  | { k: "index"; obj: Expr; idx: Expr }
  | { k: "unary"; op: "!" | "-"; arg: Expr }
  | { k: "bin"; op: BinOp; l: Expr; r: Expr }
  | { k: "cond"; test: Expr; a: Expr; b: Expr }
  | { k: "call"; fn: string; args: Expr[] };

export type BinOp =
  | "*" | "/" | "%" | "+" | "-" | "<" | "<=" | ">" | ">=" | "==" | "!=" | "&&" | "||" | "??";

export class ExprError extends Error {
  constructor(message: string, public pos: number) {
    super(message);
  }
}

// ------------------------------------------------------------------- tokens

type Tok =
  | { t: "num"; v: number; pos: number }
  | { t: "str"; v: string; pos: number }
  | { t: "id"; v: string; pos: number }
  | { t: "op"; v: string; pos: number }
  | { t: "end"; pos: number };

const OPS = ["<=", ">=", "==", "!=", "&&", "||", "??", "(", ")", "[", "]", ",", ".", "?", ":", "!", "-", "+", "*", "/", "%", "<", ">"];

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
    } else if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/.exec(src.slice(i))!;
      out.push({ t: "num", v: Number(m[0]), pos: i });
      i += m[0].length;
    } else if (c === "'" || c === '"') {
      let v = "";
      let j = i + 1;
      for (;;) {
        if (j >= src.length) throw new ExprError("unterminated string", i);
        const d = src[j];
        if (d === c) break;
        if (d === "\\") {
          const e = src[j + 1];
          const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"' };
          if (e === undefined || !(e in map)) throw new ExprError(`unknown escape \\${e ?? ""}`, j);
          v += map[e];
          j += 2;
        } else {
          v += d;
          j++;
        }
      }
      out.push({ t: "str", v, pos: i });
      i = j + 1;
    } else if (/[A-Za-z_$]/.test(c)) {
      const m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(src.slice(i))!;
      out.push({ t: "id", v: m[0], pos: i });
      i += m[0].length;
    } else if (c === "=" && src[i + 1] === "=" && src[i + 2] === "=") {
      throw new ExprError("use == (it is already strict), not ===", i);
    } else if (c === "!" && src[i + 1] === "=" && src[i + 2] === "=") {
      throw new ExprError("use != (it is already strict), not !==", i);
    } else {
      const op = OPS.find((o) => src.startsWith(o, i));
      if (!op) throw new ExprError(`unexpected character '${c}'`, i);
      out.push({ t: "op", v: op, pos: i });
      i += op.length;
    }
  }
  out.push({ t: "end", pos: src.length });
  return out;
}

// ------------------------------------------------------------------- parser

const BIN_LEVELS: BinOp[][] = [
  ["??"],
  ["||"],
  ["&&"],
  ["==", "!="],
  ["<", "<=", ">", ">="],
  ["+", "-"],
  ["*", "/", "%"],
];

/** Parses an expression. Throws ExprError. */
export function parseExpr(src: string): Expr {
  if (src.length > LIMITS.maxExprLength) throw new ExprError(`expression longer than ${LIMITS.maxExprLength} characters`, 0);
  const toks = tokenize(src);
  let p = 0;
  let nodes = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => toks[p].t === "op" && (toks[p] as { v: string }).v === v;
  const take = () => toks[p++];
  const mk = <T extends Expr>(e: T): T => {
    if (++nodes > LIMITS.maxExprNodes) throw new ExprError("expression too large", peek().pos);
    return e;
  };
  const expect = (v: string) => {
    if (!isOp(v)) throw new ExprError(`expected '${v}'`, peek().pos);
    p++;
  };

  const ternary = (depth: number): Expr => {
    const test = binary(0, depth);
    if (isOp("?")) {
      take();
      const a = ternary(depth + 1);
      expect(":");
      const b = ternary(depth + 1);
      return mk({ k: "cond", test, a, b });
    }
    return test;
  };

  const binary = (level: number, depth: number): Expr => {
    if (depth > LIMITS.maxExprDepth) throw new ExprError("expression nested too deeply", peek().pos);
    if (level === BIN_LEVELS.length) return unary(depth);
    let l = binary(level + 1, depth);
    for (;;) {
      const t = peek();
      if (t.t === "op" && (BIN_LEVELS[level] as string[]).includes(t.v)) {
        take();
        const r = binary(level + 1, depth);
        l = mk({ k: "bin", op: t.v as BinOp, l, r });
      } else return l;
    }
  };

  const unary = (depth: number): Expr => {
    if (depth > LIMITS.maxExprDepth) throw new ExprError("expression nested too deeply", peek().pos);
    if (isOp("!") || isOp("-")) {
      const op = (take() as { v: string }).v as "!" | "-";
      return mk({ k: "unary", op, arg: unary(depth + 1) });
    }
    return postfix(depth);
  };

  const postfix = (depth: number): Expr => {
    let e = primary(depth);
    for (;;) {
      if (isOp(".")) {
        take();
        const t = take();
        if (t.t !== "id") throw new ExprError("expected a name after '.'", t.pos);
        e = mk({ k: "member", obj: e, prop: t.v });
      } else if (isOp("[")) {
        take();
        const idx = ternary(depth + 1);
        expect("]");
        e = mk({ k: "index", obj: e, idx });
      } else return e;
    }
  };

  const primary = (depth: number): Expr => {
    if (depth > LIMITS.maxExprDepth) throw new ExprError("expression nested too deeply", peek().pos);
    const t = take();
    switch (t.t) {
      case "num":
        return mk({ k: "num", v: t.v });
      case "str":
        return mk({ k: "str", v: t.v });
      case "id": {
        if (t.v === "true" || t.v === "false") return mk({ k: "bool", v: t.v === "true" });
        if (t.v === "null") return mk({ k: "null" });
        if (isOp("(")) {
          take();
          const args: Expr[] = [];
          if (!isOp(")")) {
            for (;;) {
              args.push(ternary(depth + 1));
              if (isOp(",")) take();
              else break;
            }
          }
          expect(")");
          return mk({ k: "call", fn: t.v, args });
        }
        return mk({ k: "id", name: t.v });
      }
      case "op":
        if (t.v === "(") {
          const e = ternary(depth + 1);
          expect(")");
          return e;
        }
        if (t.v === "[") {
          const items: Expr[] = [];
          if (!isOp("]")) {
            for (;;) {
              items.push(ternary(depth + 1));
              if (isOp(",")) take();
              else break;
            }
          }
          expect("]");
          return mk({ k: "list", items });
        }
        throw new ExprError(`unexpected '${t.v}'`, t.pos);
      default:
        throw new ExprError("unexpected end of expression", t.pos);
    }
  };

  const e = ternary(0);
  if (peek().t !== "end") throw new ExprError("unexpected text after the expression", peek().pos);
  return e;
}

// ------------------------------------------------------------------- templates

export type TemplatePart = string | Expr;

/** Splits text with {{expr}} holes. Throws ExprError (positions are inside the whole text). */
export function parseTemplate(src: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf("{{", i);
    if (open < 0) {
      parts.push(src.slice(i));
      break;
    }
    if (open > i) parts.push(src.slice(i, open));
    const close = src.indexOf("}}", open + 2);
    if (close < 0) throw new ExprError("'{{' without '}}'", open);
    try {
      parts.push(parseExpr(src.slice(open + 2, close)));
    } catch (e) {
      if (e instanceof ExprError) throw new ExprError(e.message, open + 2 + e.pos);
      throw e;
    }
    i = close + 2;
  }
  return parts;
}

export const hasHoles = (s: string): boolean => s.includes("{{");

// ------------------------------------------------------------------- functions

const asNum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The calls an expression may make. Everything is pure and total: a wrong argument gives null. */
export const FUNCTIONS: Record<string, (...a: unknown[]) => unknown> = {
  len: (x) =>
    typeof x === "string" || Array.isArray(x)
      ? x.length
      : x && typeof x === "object"
        ? Object.keys(x).length
        : 0,
  includes: (c, v) => (typeof c === "string" ? typeof v === "string" && c.includes(v) : Array.isArray(c) ? c.some((x) => x === v) : false),
  startsWith: (s, p) => typeof s === "string" && typeof p === "string" && s.startsWith(p),
  endsWith: (s, p) => typeof s === "string" && typeof p === "string" && s.endsWith(p),
  lower: (s) => (typeof s === "string" ? s.toLowerCase() : null),
  upper: (s) => (typeof s === "string" ? s.toUpperCase() : null),
  trim: (s) => (typeof s === "string" ? s.trim() : null),
  round: (x, d) => {
    const n = asNum(x);
    if (n === null) return null;
    const f = 10 ** Math.min(Math.max(asNum(d) ?? 0, 0), 12);
    return Math.round(n * f) / f;
  },
  floor: (x) => (asNum(x) === null ? null : Math.floor(x as number)),
  ceil: (x) => (asNum(x) === null ? null : Math.ceil(x as number)),
  abs: (x) => (asNum(x) === null ? null : Math.abs(x as number)),
  min: (...a) => (a.length && a.every((x) => asNum(x) !== null) ? Math.min(...(a as number[])) : null),
  max: (...a) => (a.length && a.every((x) => asNum(x) !== null) ? Math.max(...(a as number[])) : null),
  str: (x) => (x === null || x === undefined ? "" : typeof x === "object" ? JSON.stringify(x) : String(x)),
  num: (x) => {
    const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
    return Number.isFinite(n) ? n : null;
  },
  coalesce: (...a) => a.find((x) => x !== null && x !== undefined) ?? null,
  join: (l, sep) => (Array.isArray(l) ? l.map((x) => (x === null || x === undefined ? "" : String(x))).join(typeof sep === "string" ? sep : ",") : null),
  keys: (o) => (o && typeof o === "object" && !Array.isArray(o) ? Object.keys(o) : []),
};

// ------------------------------------------------------------------- checking

/** What names an expression may use, for the compiler's scope check. */
export interface Scope {
  /** Declared state fields. */
  state: ReadonlySet<string>;
  /** Declared `<Data id>`s. */
  data: ReadonlySet<string>;
  /** Loop variables in scope. */
  locals: ReadonlySet<string>;
}

export interface ExprRefs {
  /** State fields read (first segment only). */
  state: Set<string>;
  data: Set<string>;
  logic: Set<string>;
}

/** Names reserved by the language. They cannot be state fields, data ids or loop variables. */
export const RESERVED = new Set(["true", "false", "null", "$state", "$data", "$logic"]);

/** Problems with how `e` uses names and functions: an empty list means it is fine. */
export function checkExpr(e: Expr, scope: Scope, refs?: ExprRefs): string[] {
  const errors: string[] = [];
  const walk = (x: Expr): void => {
    switch (x.k) {
      case "id":
        if (x.name === "$state" || x.name === "$data" || x.name === "$logic") {
          errors.push(`${x.name} needs a name after it, like ${x.name}.something`);
        } else if (x.name.startsWith("$")) {
          errors.push(`unknown name ${x.name} (only $state, $data and $logic start with $)`);
        } else if (scope.locals.has(x.name)) {
          // a loop variable
        } else if (scope.state.has(x.name)) {
          refs?.state.add(x.name);
        } else {
          errors.push(`unknown name '${x.name}': it is not a state field or a loop variable here`);
        }
        return;
      case "member": {
        const root = x.obj;
        if (root.k === "id" && (root.name === "$state" || root.name === "$data" || root.name === "$logic")) {
          if (root.name === "$state") {
            if (!scope.state.has(x.prop)) errors.push(`unknown state field '${x.prop}'`);
            else refs?.state.add(x.prop);
          } else if (root.name === "$data") {
            if (!scope.data.has(x.prop)) errors.push(`no <Data id="${x.prop}"> on this page`);
            else refs?.data.add(x.prop);
          } else refs?.logic.add(x.prop);
          return;
        }
        walk(x.obj);
        return;
      }
      case "index": {
        const root = x.obj;
        if (root.k === "id" && (root.name === "$state" || root.name === "$data" || root.name === "$logic")) {
          if (x.idx.k !== "str") {
            errors.push(`${root.name}[...] needs a quoted name, like ${root.name}['x']`);
            return;
          }
          walk({ k: "member", obj: root, prop: x.idx.v });
          return;
        }
        walk(x.obj);
        walk(x.idx);
        return;
      }
      case "unary":
        return walk(x.arg);
      case "bin":
        walk(x.l);
        walk(x.r);
        return;
      case "cond":
        walk(x.test);
        walk(x.a);
        walk(x.b);
        return;
      case "list":
        x.items.forEach(walk);
        return;
      case "call":
        if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, x.fn)) errors.push(`unknown function ${x.fn}()`);
        x.args.forEach(walk);
        return;
      default:
        return;
    }
  };
  walk(e);
  return errors;
}

// ------------------------------------------------------------------- evaluation

export interface EvalContext {
  state: Record<string, unknown>;
  data?: Record<string, unknown>;
  logic?: Record<string, unknown>;
  /** Loop variables. They win over state fields. */
  locals?: Record<string, unknown>;
}

const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);
const own = (o: unknown, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Own-property read: never reaches the prototype chain, so `constructor` and friends are null. */
function getProp(obj: unknown, key: unknown): unknown {
  if (obj === null || obj === undefined) return null;
  if (typeof obj === "string") {
    if (key === "length") return obj.length;
    if (typeof key === "number" && Number.isInteger(key) && key >= 0) return key < obj.length ? obj[key] : null;
    return null;
  }
  if (typeof obj !== "object") return null;
  if (Array.isArray(obj)) {
    if (key === "length") return obj.length;
    if (typeof key === "number" && Number.isInteger(key) && key >= 0) return key < obj.length ? obj[key] ?? null : null;
    return null;
  }
  if (typeof key !== "string" || BLOCKED.has(key)) return null;
  return own(obj, key) ? ((obj as Record<string, unknown>)[key] ?? null) : null;
}

const norm = (v: unknown): unknown => (v === undefined ? null : v);

/** Runs an expression. Never throws for a well-parsed expression; anything off is null. */
export function evaluate(e: Expr, ctx: EvalContext): unknown {
  const ev = (x: Expr): unknown => {
    switch (x.k) {
      case "num":
      case "str":
      case "bool":
        return x.v;
      case "null":
        return null;
      case "list":
        return x.items.map(ev);
      case "id": {
        if (x.name === "$state") return ctx.state;
        if (x.name === "$data") return ctx.data ?? {};
        if (x.name === "$logic") return ctx.logic ?? {};
        if (ctx.locals && own(ctx.locals, x.name)) return norm(ctx.locals[x.name]);
        return own(ctx.state, x.name) ? norm(ctx.state[x.name]) : null;
      }
      case "member":
        return getProp(ev(x.obj), x.prop);
      case "index":
        return getProp(ev(x.obj), ev(x.idx));
      case "unary": {
        const v = ev(x.arg);
        if (x.op === "!") return !v;
        return typeof v === "number" ? -v : null;
      }
      case "cond":
        return ev(x.test) ? ev(x.a) : ev(x.b);
      case "call": {
        // own functions only: `toString(1)` or `constructor(...)` must not reach Object.prototype
        const fn = own(FUNCTIONS, x.fn) ? FUNCTIONS[x.fn] : undefined;
        return fn ? norm(fn(...x.args.map(ev))) : null;
      }
      case "bin": {
        if (x.op === "&&") {
          const l = ev(x.l);
          return l ? ev(x.r) : l;
        }
        if (x.op === "||") {
          const l = ev(x.l);
          return l ? l : ev(x.r);
        }
        if (x.op === "??") {
          const l = ev(x.l);
          return l === null ? ev(x.r) : l;
        }
        const l = ev(x.l);
        const r = ev(x.r);
        switch (x.op) {
          case "==":
            return l === r;
          case "!=":
            return l !== r;
          case "+":
            if (typeof l === "number" && typeof r === "number") return l + r;
            if (typeof l === "string" && typeof r === "string") return l + r;
            return null;
          case "<":
          case "<=":
          case ">":
          case ">=": {
            const ok = (typeof l === "number" && typeof r === "number") || (typeof l === "string" && typeof r === "string");
            if (!ok) return false;
            const a = l as number;
            const b = r as number;
            return x.op === "<" ? a < b : x.op === "<=" ? a <= b : x.op === ">" ? a > b : a >= b;
          }
          default: {
            if (typeof l !== "number" || typeof r !== "number") return null;
            const v = x.op === "-" ? l - r : x.op === "*" ? l * r : x.op === "/" ? l / r : l % r;
            return Number.isFinite(v) ? v : null;
          }
        }
      }
    }
  };
  return ev(e);
}

/** Fills the holes of a parsed template. Null and undefined print as nothing. */
export function renderTemplate(parts: TemplatePart[], ctx: EvalContext): string {
  return parts
    .map((p) => {
      if (typeof p === "string") return p;
      const v = evaluate(p, ctx);
      return v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    })
    .join("");
}

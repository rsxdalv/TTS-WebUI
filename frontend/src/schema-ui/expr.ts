/**
 * The expression language of schema pages (lane A): a small, safe subset of
 * JavaScript expressions that a page writes as a string, for example
 * `model == 'v2' && !chunked` or `$data.voices`. It never reaches `eval` or
 * `Function`: the string is parsed to a tree and the tree is walked.
 *
 *   literals   1  1.5  'a'  "a"  true  false  null  [1, 'a']
 *   names      model          a key of the page's state (or a loop variable)
 *              $state.model   the same, explicitly
 *              $data.voices   what a <Data> loaded
 *              $run.generate.pending   the state of an action
 *   members    a.b  a[0]  a['b']   (own properties only; no prototypes)
 *   operators  ! - * / % + - < <= > >= in == != && || ?? ?:
 *   calls      only the whitelisted functions in FUNCTIONS: len(x), includes(x, y), ...
 *
 * `==` and `!=` are strict (JavaScript's `===` and `!==`). Anything that goes
 * wrong while a page is drawn (a missing key, a type mix-up) gives undefined;
 * only a malformed expression is an error, and compile() reports it with its
 * position.
 */

export class ExprError extends Error {
  constructor(
    message: string,
    public pos: number,
    public source: string
  ) {
    super(`${message} (at ${pos} in "${source}")`);
    this.name = "ExprError";
  }
}

type Node =
  | { k: "lit"; v: unknown }
  | { k: "arr"; items: Node[] }
  | { k: "id"; name: string }
  | { k: "mem"; obj: Node; key: Node }
  | { k: "call"; fn: string; args: Node[] }
  | { k: "un"; op: "!" | "-"; arg: Node }
  | { k: "bin"; op: string; l: Node; r: Node }
  | { k: "cond"; test: Node; a: Node; b: Node };

export type Expr = { source: string; ast: Node };

export type Scope = {
  /** Loop variables and `$index`: looked up first. */
  vars?: Record<string, unknown>;
  state?: Record<string, unknown>;
  data?: Record<string, unknown>;
  run?: Record<string, unknown>;
};

const MAX_SOURCE = 500;
const MAX_DEPTH = 40;

// ---------------------------------------------------------------- tokens

type Tok = { t: "num" | "str" | "id" | "op" | "end"; v: string | number; pos: number };

const OPS = ["<=", ">=", "==", "!=", "&&", "||", "??", "<", ">", "+", "-", "*", "/", "%", "!", "?", ":", "(", ")", "[", "]", ",", "."];

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
      continue;
    }
    if (c >= "0" && c <= "9") {
      let j = i;
      while (j < src.length && src[j] >= "0" && src[j] <= "9") j++;
      if (src[j] === "." && src[j + 1] >= "0" && src[j + 1] <= "9") {
        j++;
        while (j < src.length && src[j] >= "0" && src[j] <= "9") j++;
      }
      out.push({ t: "num", v: Number(src.slice(i, j)), pos: i });
      i = j;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      let s = "";
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\" && j + 1 < src.length) {
          const n = src[j + 1];
          s += n === "n" ? "\n" : n === "t" ? "\t" : n;
          j += 2;
        } else {
          s += src[j++];
        }
      }
      if (j >= src.length) throw new ExprError("unterminated string", i, src);
      out.push({ t: "str", v: s, pos: i });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j), pos: i });
      i = j;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) {
      out.push({ t: "op", v: op, pos: i });
      i += op.length;
      continue;
    }
    throw new ExprError(`unexpected "${c}"`, i, src);
  }
  out.push({ t: "end", v: "", pos: src.length });
  return out;
}

// ---------------------------------------------------------------- parser

// Binary operators by precedence, loosest first. `in` is a word operator.
const LEVELS: string[][] = [["??"], ["||"], ["&&"], ["==", "!="], ["<", "<=", ">", ">=", "in"], ["+", "-"], ["*", "/", "%"]];

class Parser {
  private p = 0;
  private depth = 0;
  constructor(
    private toks: Tok[],
    private src: string
  ) {}

  private peek = () => this.toks[this.p];
  private isOp = (v: string) => this.peek().t === "op" && this.peek().v === v;
  private fail(msg: string): never {
    throw new ExprError(msg, this.peek().pos, this.src);
  }
  private eatOp(v: string) {
    if (!this.isOp(v)) this.fail(`expected "${v}"`);
    this.p++;
  }
  private enter() {
    if (++this.depth > MAX_DEPTH) this.fail("expression is nested too deeply");
  }

  parse(): Node {
    const n = this.ternary();
    if (this.peek().t !== "end") this.fail(`unexpected "${this.peek().v}"`);
    return n;
  }

  private ternary(): Node {
    this.enter();
    const test = this.binary(0);
    let node = test;
    if (this.isOp("?")) {
      this.p++;
      const a = this.ternary();
      this.eatOp(":");
      const b = this.ternary();
      node = { k: "cond", test, a, b };
    }
    this.depth--;
    return node;
  }

  private matchOp(level: string[]): string | undefined {
    const t = this.peek();
    if (t.t === "op" && level.includes(t.v as string)) return t.v as string;
    if (t.t === "id" && t.v === "in" && level.includes("in")) return "in";
    return undefined;
  }

  private binary(level: number): Node {
    if (level >= LEVELS.length) return this.unary();
    let l = this.binary(level + 1);
    for (;;) {
      const op = this.matchOp(LEVELS[level]);
      if (!op) return l;
      this.p++;
      const r = this.binary(level + 1);
      l = { k: "bin", op, l, r };
    }
  }

  private unary(): Node {
    this.enter();
    let n: Node;
    if (this.isOp("!")) {
      this.p++;
      n = { k: "un", op: "!", arg: this.unary() };
    } else if (this.isOp("-")) {
      this.p++;
      n = { k: "un", op: "-", arg: this.unary() };
    } else {
      n = this.postfix();
    }
    this.depth--;
    return n;
  }

  private postfix(): Node {
    let n = this.primary();
    for (;;) {
      if (this.isOp(".")) {
        this.p++;
        const t = this.peek();
        if (t.t !== "id") this.fail("expected a name after .");
        this.p++;
        n = { k: "mem", obj: n, key: { k: "lit", v: t.v } };
      } else if (this.isOp("[")) {
        this.p++;
        const key = this.ternary();
        this.eatOp("]");
        n = { k: "mem", obj: n, key };
      } else {
        return n;
      }
    }
  }

  private primary(): Node {
    const t = this.peek();
    if (t.t === "num" || t.t === "str") {
      this.p++;
      return { k: "lit", v: t.v };
    }
    if (t.t === "id") {
      this.p++;
      const name = t.v as string;
      if (name === "true") return { k: "lit", v: true };
      if (name === "false") return { k: "lit", v: false };
      if (name === "null") return { k: "lit", v: null };
      if (this.isOp("(")) {
        if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, name)) {
          throw new ExprError(`unknown function ${name}`, t.pos, this.src);
        }
        this.p++;
        const args: Node[] = [];
        if (!this.isOp(")")) {
          for (;;) {
            args.push(this.ternary());
            if (this.isOp(",")) this.p++;
            else break;
          }
        }
        this.eatOp(")");
        return { k: "call", fn: name, args };
      }
      return { k: "id", name };
    }
    if (this.isOp("(")) {
      this.p++;
      const n = this.ternary();
      this.eatOp(")");
      return n;
    }
    if (this.isOp("[")) {
      this.p++;
      const items: Node[] = [];
      if (!this.isOp("]")) {
        for (;;) {
          items.push(this.ternary());
          if (this.isOp(",")) this.p++;
          else break;
        }
      }
      this.eatOp("]");
      return { k: "arr", items };
    }
    return this.fail(t.t === "end" ? "the expression ends too early" : `unexpected "${t.v}"`);
  }
}

const cache = new Map<string, Expr>();

/** Parses an expression. Throws ExprError for a malformed one. Results are cached by source. */
export function compile(source: string): Expr {
  const hit = cache.get(source);
  if (hit) return hit;
  if (source.length > MAX_SOURCE) throw new ExprError("expression is too long", 0, source.slice(0, 40) + "...");
  const expr = { source, ast: new Parser(tokenize(source), source).parse() };
  if (cache.size > 2000) cache.clear();
  cache.set(source, expr);
  return expr;
}

// ------------------------------------------------------------ evaluation

const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** The functions an expression may call. All are pure and total: odd input gives undefined or a plain value. */
export const FUNCTIONS: Record<string, (...a: any[]) => unknown> = {
  len: (x) => (typeof x === "string" || Array.isArray(x) ? x.length : x && typeof x === "object" ? Object.keys(x).length : 0),
  includes: (x, y) => (typeof x === "string" ? typeof y === "string" && x.includes(y) : Array.isArray(x) ? x.includes(y) : false),
  startsWith: (x, y) => typeof x === "string" && typeof y === "string" && x.startsWith(y),
  endsWith: (x, y) => typeof x === "string" && typeof y === "string" && x.endsWith(y),
  lower: (x) => (typeof x === "string" ? x.toLowerCase() : x),
  upper: (x) => (typeof x === "string" ? x.toUpperCase() : x),
  has: (o, k) => !!o && typeof o === "object" && hasOwn(o as object, String(k)),
  keys: (o) => (o && typeof o === "object" ? Object.keys(o) : []),
  join: (a, sep = ", ") => (Array.isArray(a) ? a.join(String(sep)) : ""),
  str: (x) => (x === undefined || x === null ? "" : String(x)),
  num: (x) => (x === "" || x === null || x === undefined ? NaN : Number(x)),
  round: (x, d = 0) => (typeof x === "number" ? Math.round(x * 10 ** Number(d)) / 10 ** Number(d) : x),
  floor: (x) => (typeof x === "number" ? Math.floor(x) : x),
  ceil: (x) => (typeof x === "number" ? Math.ceil(x) : x),
  abs: (x) => (typeof x === "number" ? Math.abs(x) : x),
  min: (...a) => Math.min(...a.map(Number)),
  max: (...a) => Math.max(...a.map(Number)),
};

const member = (obj: unknown, key: unknown): unknown => {
  if (obj === null || obj === undefined) return undefined;
  if (Array.isArray(obj)) {
    if (key === "length") return obj.length;
    return typeof key === "number" && Number.isInteger(key) ? obj[key] : undefined;
  }
  if (typeof obj === "string") return key === "length" ? obj.length : undefined;
  if (typeof obj === "object" && (typeof key === "string" || typeof key === "number")) {
    const k = String(key);
    return hasOwn(obj as object, k) ? (obj as Record<string, unknown>)[k] : undefined;
  }
  return undefined;
};

function lookup(name: string, scope: Scope): unknown {
  if (scope.vars && hasOwn(scope.vars, name)) return scope.vars[name];
  if (name === "$state") return scope.state ?? {};
  if (name === "$data") return scope.data ?? {};
  if (name === "$run") return scope.run ?? {};
  if (scope.state && hasOwn(scope.state, name)) return scope.state[name];
  return undefined;
}

function walk(n: Node, scope: Scope): unknown {
  switch (n.k) {
    case "lit":
      return n.v;
    case "arr":
      return n.items.map((i) => walk(i, scope));
    case "id":
      return lookup(n.name, scope);
    case "mem":
      return member(walk(n.obj, scope), walk(n.key, scope));
    case "call":
      return FUNCTIONS[n.fn](...n.args.map((a) => walk(a, scope)));
    case "un": {
      const v = walk(n.arg, scope);
      return n.op === "!" ? !v : typeof v === "number" ? -v : undefined;
    }
    case "cond":
      return walk(n.test, scope) ? walk(n.a, scope) : walk(n.b, scope);
    case "bin": {
      if (n.op === "&&") {
        const l = walk(n.l, scope);
        return l ? walk(n.r, scope) : l;
      }
      if (n.op === "||") {
        const l = walk(n.l, scope);
        return l ? l : walk(n.r, scope);
      }
      if (n.op === "??") {
        const l = walk(n.l, scope);
        return l === undefined || l === null ? walk(n.r, scope) : l;
      }
      const l = walk(n.l, scope);
      const r = walk(n.r, scope);
      switch (n.op) {
        case "==":
          return l === r;
        case "!=":
          return l !== r;
        case "in":
          return Array.isArray(r) ? r.includes(l) : r && typeof r === "object" && (typeof l === "string" || typeof l === "number") ? hasOwn(r as object, String(l)) : typeof r === "string" && typeof l === "string" ? r.includes(l) : false;
        case "+":
          return typeof l === "number" && typeof r === "number" ? l + r : typeof l === "string" || typeof r === "string" ? String(l ?? "") + String(r ?? "") : undefined;
      }
      if (typeof l === "number" && typeof r === "number") {
        switch (n.op) {
          case "-":
            return l - r;
          case "*":
            return l * r;
          case "/":
            return r === 0 ? undefined : l / r;
          case "%":
            return r === 0 ? undefined : l % r;
          case "<":
            return l < r;
          case "<=":
            return l <= r;
          case ">":
            return l > r;
          case ">=":
            return l >= r;
        }
      }
      if (typeof l === "string" && typeof r === "string") {
        switch (n.op) {
          case "<":
            return l < r;
          case "<=":
            return l <= r;
          case ">":
            return l > r;
          case ">=":
            return l >= r;
        }
      }
      return undefined;
    }
  }
}

/** Evaluates a compiled expression. Never throws: a runtime surprise is undefined. */
export function run(expr: Expr, scope: Scope): unknown {
  try {
    return walk(expr.ast, scope);
  } catch {
    return undefined;
  }
}

/** Compiles and evaluates `source`. A malformed one is reported once to the console and is undefined. */
const reported = new Set<string>();
export function evaluate(source: string, scope: Scope): unknown {
  try {
    return run(compile(source), scope);
  } catch (e) {
    if (!reported.has(source)) {
      reported.add(source);
      console.warn("[schema-ui] bad expression:", (e as Error).message);
    }
    return undefined;
  }
}

/** Does `source` parse? Page checks use it to report a bad expression with its position. */
export function check(source: string): ExprError | null {
  try {
    compile(source);
    return null;
  } catch (e) {
    return e instanceof ExprError ? e : new ExprError(String(e), 0, source);
  }
}

// ---------------------------------------------------------- templates

/**
 * Text with `{expression}` holes: "Voice {v.label} ({len($data.voices)})".
 * A string that is exactly one hole gives the raw value (a number stays a
 * number, an array an array). A `{` that does not close is plain text.
 */
export function interpolate(text: string, scope: Scope): unknown {
  if (!text.includes("{")) return text;
  const parts: Array<string | { src: string }> = [];
  let i = 0;
  let lit = "";
  while (i < text.length) {
    if (text[i] === "{") {
      const end = closing(text, i);
      if (end > 0) {
        if (lit) parts.push(lit);
        lit = "";
        parts.push({ src: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    lit += text[i++];
  }
  if (lit) parts.push(lit);
  if (parts.length === 1 && typeof parts[0] !== "string") return evaluate((parts[0] as { src: string }).src, scope);
  return parts
    .map((p) => {
      if (typeof p === "string") return p;
      const v = evaluate(p.src, scope);
      return v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    })
    .join("");
}

/** Index of the `}` that closes the `{` at `from`, skipping quoted strings; -1 when it does not close. */
function closing(text: string, from: number): number {
  let depth = 0;
  let quote = "";
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === "'" || c === '"') quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return -1;
}

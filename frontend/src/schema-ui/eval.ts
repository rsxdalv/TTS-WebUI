import { evaluate, hasHoles, parseExpr, parseTemplate, renderTemplate } from "./contract";
import type { EvalContext, Expr, TemplatePart } from "./contract";

// A page is checked before it is drawn, so its expressions parse. These still never throw: the renderer must not
// fall over on a page that slipped through, and a bad one is reported once.
const exprs = new Map<string, Expr | null>();
const tpls = new Map<string, TemplatePart[] | null>();
const reported = new Set<string>();
const report = (src: string, e: unknown) => {
  if (reported.has(src)) return;
  reported.add(src);
  console.warn("[schema-ui] bad expression:", (e as Error).message, JSON.stringify(src));
};
const cap = <K, V>(m: Map<K, V>) => m.size > 4000 && m.clear();

/** Evaluates an expression string against the page's state, data and loop variables. A bad one is null. */
export function ev(src: string, ctx: EvalContext): unknown {
  let e = exprs.get(src);
  if (e === undefined) {
    cap(exprs);
    try {
      e = parseExpr(src);
    } catch (err) {
      report(src, err);
      e = null;
    }
    exprs.set(src, e);
  }
  return e ? evaluate(e, ctx) : null;
}

/** Fills the `{{ }}` holes of a text. */
export function tpl(src: string, ctx: EvalContext): string {
  if (!hasHoles(src)) return src;
  let p = tpls.get(src);
  if (p === undefined) {
    cap(tpls);
    try {
      p = parseTemplate(src);
    } catch (err) {
      report(src, err);
      p = null;
    }
    tpls.set(src, p);
  }
  return p ? renderTemplate(p, ctx) : src;
}

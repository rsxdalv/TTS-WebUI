/**
 * A JSX runtime that builds plain data instead of React elements.
 *
 *   /** @jsxImportSource @tts-webui/ui-json *\/
 *
 * With it, `<Slider bind="temperature" min={0} max={1} />` evaluates to
 * `{ type: "Slider", props: { bind: "temperature", min: 0, max: 1 } }`. The
 * page file is ordinary code that runs once, at build time (so `.map()` and
 * constants work); what it returns is the tree that `compile` checks.
 */

import type { Node } from "./schema";
import type { HTML_TAGS } from "./schema";

export type Child = Node | string | number | boolean | null | undefined | Child[];

function flatten(children: unknown, out: Array<Node | string> = []): Array<Node | string> {
  if (children === null || children === undefined || typeof children === "boolean") return out;
  if (Array.isArray(children)) {
    for (const c of children) flatten(c, out);
    return out;
  }
  if (typeof children === "string" || typeof children === "number") {
    const s = String(children);
    if (s === "") return out;
    const last = out[out.length - 1];
    if (typeof last === "string") out[out.length - 1] = last + s;
    else out.push(s);
    return out;
  }
  if (typeof children === "object" && typeof (children as Node).type === "string") {
    const n = children as Node;
    if (n.type === "Fragment") return flatten(n.children ?? [], out);
    out.push(n);
    return out;
  }
  throw new TypeError(`a page child must be a node or text, got ${typeof children}`);
}

export function jsx(
  type: string | ((props: any) => Node),
  props: Record<string, unknown> | null,
  _key?: string | number,
): Node {
  const { children, ...rest } = props ?? {};
  if (typeof type === "function") return type({ ...rest, children });
  const node: Node = { type };
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(rest)) if (v !== undefined) clean[k] = v;
  if (Object.keys(clean).length) node.props = clean;
  const kids = flatten(children);
  if (kids.length) node.children = kids;
  return node;
}

export const jsxs = jsx;

export function Fragment(props: { children?: Child }): Node {
  return { type: "Fragment", children: flatten(props.children) };
}

type HtmlTag = (typeof HTML_TAGS)[number];
interface HtmlProps {
  className?: string;
  children?: Child;
}

export declare namespace JSX {
  type Element = Node;
  interface ElementChildrenAttribute {
    children: {};
  }
  interface IntrinsicAttributes {
    key?: string | number;
  }
  type IntrinsicElements = { [K in HtmlTag]: HtmlProps };
}

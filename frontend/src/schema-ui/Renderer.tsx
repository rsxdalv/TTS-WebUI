import React from "react";
import { evaluate, interpolate, type Scope } from "./expr";
import { EXPR_PROPS, type Json, type SchemaNode } from "./types";
import { useRuntime } from "./runtime";
import { tagFor, type ElementNode, type TagProps } from "./registry";

/** HTML tags a page may use for layout and text. They take `className`, `title` and `id` and nothing else. */
const HTML_TAGS = new Set(["div", "span", "p", "h1", "h2", "h3", "h4", "small", "strong", "em", "code", "ul", "ol", "li", "hr", "br", "section", "header", "footer", "pre"]);
const HTML_PROPS = ["className", "title", "id"];

/** The scope of an expression at this point of the page: the state, the data, the actions and the loop variables. */
export function useScope(vars?: Record<string, unknown>): Scope {
  const rt = useRuntime();
  return React.useMemo(() => ({ vars, state: rt?.state, data: rt?.data, run: rt?.runs }), [vars, rt?.state, rt?.data, rt?.runs]);
}

const resolveValue = (v: Json, scope: Scope): Json => {
  if (typeof v === "string") return interpolate(v, scope) as Json;
  if (Array.isArray(v)) return v.map((x) => resolveValue(x, scope));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveValue(x, scope)]));
  return v;
};

/** The props of a node with their expressions and templates filled in. Props in EXPR_PROPS are a whole expression. */
export function resolveProps(props: Record<string, Json> | undefined, scope: Scope): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    out[k] = EXPR_PROPS.has(k) && typeof v === "string" ? evaluate(v, scope) : resolveValue(v, scope);
  }
  return out;
}

/** One failed component must not take the page down with it. */
class Safe extends React.Component<{ name: string; children: React.ReactNode }, { error?: string }> {
  state: { error?: string } = {};
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="rounded border border-destructive p-2 text-xs text-destructive">
          &lt;{this.props.name}&gt; failed: {this.state.error}
        </div>
      );
    }
    return this.props.children;
  }
}

export function Nodes({ nodes, vars }: { nodes?: SchemaNode[]; vars?: Record<string, unknown> }) {
  return (
    <>
      {(nodes ?? []).map((n, i) => (
        <NodeView key={i} node={n} vars={vars} />
      ))}
    </>
  );
}

export function NodeView({ node, vars }: { node: SchemaNode; vars?: Record<string, unknown> }) {
  const scope = useScope(vars);
  if (typeof node === "string") {
    const v = interpolate(node, scope);
    return <>{v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)}</>;
  }
  if (!node || typeof node !== "object" || typeof node.type !== "string") return null;
  const el = node as ElementNode;

  if (HTML_TAGS.has(el.type)) {
    const props = resolveProps(el.props, scope);
    const html: Record<string, unknown> = {};
    for (const k of HTML_PROPS) if (typeof props[k] === "string") html[k] = props[k];
    if (el.type === "hr" || el.type === "br") return React.createElement(el.type, html);
    return React.createElement(el.type, html, <Nodes nodes={el.children} vars={vars} />);
  }

  const Tag = tagFor(el.type);
  if (!Tag) {
    return (
      <div className="rounded border border-dashed p-2 text-xs text-muted-foreground" data-testid="unknown-tag">
        Unknown component &lt;{el.type}&gt;
      </div>
    );
  }
  // Tags that take their props raw (the page root, the control flow) resolve them themselves.
  const props = Tag.raw ? ((el.props ?? {}) as Record<string, any>) : resolveProps(el.props, scope);
  const tagProps: TagProps = { props, node: el, vars };
  return (
    <Safe name={el.type}>
      <Tag.Component {...tagProps} />
    </Safe>
  );
}

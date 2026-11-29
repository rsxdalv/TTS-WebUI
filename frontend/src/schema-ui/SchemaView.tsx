import React from "react";
import { NodeView } from "./Renderer";
import type { SchemaDoc } from "./types";
import "./tags";

/** Draws a page. The root is normally an EnginePage, which brings the state and the page chrome. */
export function SchemaView({ doc }: { doc: SchemaDoc }) {
  if (!doc || doc.schema !== 1 || !doc.page) {
    return <div className="rounded border border-destructive p-2 text-sm text-destructive">This page's schema is not version 1.</div>;
  }
  return <NodeView node={doc.page} />;
}

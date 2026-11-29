import type React from "react";
import type { Json, SchemaNode } from "./types";

export type ElementNode = { type: string; props?: { [key: string]: Json }; children?: SchemaNode[] };

export type TagProps = {
  /** The node's props, with expressions and templates filled in (raw for a tag registered with `raw`). */
  props: Record<string, any>;
  node: ElementNode;
  /** Loop variables of the enclosing <For>s. */
  vars?: Record<string, unknown>;
};

export type TagEntry = { Component: React.ComponentType<TagProps>; raw?: boolean };

const tags = new Map<string, TagEntry>();

/**
 * Adds a tag a page can use. The host registers its own in ./tags.tsx; a trusted
 * add-on (lane C) can register more. `raw` hands the component the props as the
 * page wrote them, for tags that must evaluate them later (control flow).
 */
export function registerTag(name: string, Component: React.ComponentType<TagProps>, opts?: { raw?: boolean }) {
  tags.set(name, { Component, raw: opts?.raw });
}

export const tagFor = (name: string): TagEntry | undefined => tags.get(name);
export const tagNames = (): string[] => [...tags.keys()];

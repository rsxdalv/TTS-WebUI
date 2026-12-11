import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Entry } from "./types";
import { useKeyboardNav } from "./useKeyboardNav";

const entry = (name: string, variants?: string[]) =>
  ({ name, origin: "github", variants: variants?.map((v) => ({ name: v, origin: "github" })) }) as unknown as Entry;
const items = [entry("a", ["a", "a-int8"]), entry("b"), entry("c")];

/** The attributes of each row on the first render (there is no DOM in these tests). */
const propsOf = (shown: Entry[]) => {
  let props: React.HTMLAttributes<HTMLTableRowElement>[] = [];
  const Probe = () => {
    const { rowProps } = useKeyboardNav({ items, onOpen: () => {} });
    props = shown.map(rowProps);
    return null;
  };
  renderToStaticMarkup(<Probe />);
  return props;
};

const fakeRows = () => {
  const children: object[] = [];
  const rows = [0, 1, 2].map(() => ({
    parentElement: { children },
    hasAttribute: () => true,
    focus: vi.fn(),
    click: vi.fn(),
  }));
  children.push(...rows);
  return rows;
};

const press = (key: string, row: object, target: object = row) => {
  const preventDefault = vi.fn();
  propsOf(items)[0]!.onKeyDown!({ key, target, currentTarget: row, preventDefault } as never);
  return preventDefault;
};

describe("useKeyboardNav", () => {
  it("makes the first row the one Tab stop, whichever build of a stack it shows", () => {
    expect(propsOf(items).map((p) => p.tabIndex)).toEqual([0, -1, -1]);
    expect(propsOf([entry("a-int8"), items[1]!]).map((p) => p.tabIndex)).toEqual([0, -1]);
  });

  it("moves with the arrows and Home/End, stopping at the ends", () => {
    const rows = fakeRows();
    press("ArrowDown", rows[0]!);
    press("ArrowUp", rows[2]!);
    press("End", rows[0]!);
    press("ArrowUp", rows[0]!);
    expect(rows.map((r) => r.focus.mock.calls.length)).toEqual([0, 2, 1]);
  });

  it("clicks the row on Enter", () => {
    const rows = fakeRows();
    press("Enter", rows[1]!);
    expect(rows[1]!.click).toHaveBeenCalledOnce();
  });

  it("leaves keys pressed on something inside a row, and other keys, alone", () => {
    const rows = fakeRows();
    expect(press("Enter", rows[0]!, {})).not.toHaveBeenCalled();
    expect(press("ArrowDown", rows[0]!, {})).not.toHaveBeenCalled();
    expect(press("a", rows[0]!)).not.toHaveBeenCalled();
    expect(rows[0]!.click).not.toHaveBeenCalled();
    expect(rows[1]!.focus).not.toHaveBeenCalled();
  });
});

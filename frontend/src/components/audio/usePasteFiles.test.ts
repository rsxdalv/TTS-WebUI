import { describe, expect, it, vi } from "vitest";
import { pasteIntoArea } from "./usePasteFiles";

const setup = ({ hovered = false, focused = false, files = ["clip.wav"] } = {}) => {
  const input = { disabled: false, files: null as unknown, dispatchEvent: vi.fn() };
  const area = { querySelector: () => input } as unknown as Element;
  const doc = {
    querySelector: () => (hovered ? area : null),
    activeElement: { closest: () => (focused ? area : null) },
  } as unknown as Document;
  const event = { clipboardData: { files }, defaultPrevented: false, preventDefault: vi.fn() };
  pasteIntoArea(area, event as unknown as ClipboardEvent, doc);
  return { input, event, files };
};

describe("pasteIntoArea", () => {
  it.each([{ hovered: true }, { focused: true }])("hands the files to the input when %o", (where) => {
    const { input, event, files } = setup(where);
    expect(input.files).toBe(files);
    expect(input.dispatchEvent).toHaveBeenCalledOnce();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it.each([{}, { hovered: true, files: [] }])("leaves the paste alone when %o", (where) => {
    const { input, event } = setup(where);
    expect(input.dispatchEvent).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});

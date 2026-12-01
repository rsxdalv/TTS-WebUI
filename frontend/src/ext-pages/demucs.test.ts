// @vitest-environment node
// The Demucs extension page (examples/ext-page-demucs-react): the built-in Demucs page in the page format. The common port
// checks are in portBaseline.ts; this file adds what is particular to Demucs: one audio input, four named stems per split.
import { describe, expect, it } from "vitest";
import { initialState } from "../tabs/DemucsParams";
import { find, portBaseline } from "./portBaseline";

const stems = ["drums", "bass", "other", "vocals"].map((typeName, i) => ({ audio: { data: `/stem${i}.wav` }, typeName }));

const base = await portBaseline({
  example: "ext-page-demucs-react",
  defaults: initialState,
  route: "/api/gradio/demucs_stems",
  answer: stems,
});

describe("the Demucs extension page", () => {
  it("is a list answer that lands as four history items, in the built-in page's order", async () => {
    const h = base.run(stems);
    h.box.history = [{ audio: { data: "/old.wav" }, typeName: "drums" }];
    const split = find(h.page.root, (n) => n.type === "Button" && JSON.stringify(n.props?.onClick).includes("ext:generate"));
    await h.runAction(split.props.onClick);
    expect(h.box.error).toBe("");
    expect(h.box.calls).toEqual([{ url: "/api/gradio/demucs_stems", body: { audio: initialState.audio } }]);
    expect(h.box.history.map((i) => i.typeName)).toEqual(["drums", "bass", "other", "vocals", "drums"]);
  });

  it("the split button needs an audio input", () => {
    const split = find(base.built.page.root, (n) => n.type === "Button" && JSON.stringify(n.props?.onClick).includes("ext:generate"));
    expect(split.props.disabled).toBe("!audio");
    expect(base.built.page.calls.host).toEqual(["history.add"]);
  });

  it("History labels a stem by its typeName and keeps the built-in send-to filter", () => {
    const history = find(base.built.page.root, (n) => n.type === "History");
    expect(history.props.labelKey).toBe("typeName");
    expect(history.props.filter).toEqual(["sendToDemucs"]);
  });
});

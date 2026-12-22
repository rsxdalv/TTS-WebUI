import { describe, expect, it } from "vitest";
import { missingOptions, mustFill, optionValue, shownOptions, type ModelOption } from "./audioCppModelOptions";

const num: ModelOption = { name: "duration_sec", type: "float", default: 10 };
const int: ModelOption = { name: "num_steps", type: "int" };
const flag: ModelOption = { name: "append_duration_suffix", type: "bool", default: true };
const text: ModelOption = { name: "negative_prompt", type: "string" };

describe("optionValue", () => {
  it("sends only what the user changed", () => {
    expect(optionValue(num, undefined)).toBeUndefined();
    expect(optionValue(num, "")).toBeUndefined();
    expect(optionValue(num, "  ")).toBeUndefined();
  });
  it("sends numbers as numbers", () => {
    expect(optionValue(num, "2.5")).toBe(2.5);
    expect(optionValue(int, "20")).toBe(20);
    expect(optionValue(num, "abc")).toBeUndefined();
  });
  it("sends a switch as a boolean, text as it is", () => {
    expect(optionValue(flag, false)).toBe(false);
    expect(optionValue(flag, true)).toBe(true);
    expect(optionValue(text, "music")).toBe("music");
  });
});

describe("required options of a speech model", () => {
  const instruct: ModelOption = { name: "instruct", type: "string", required: true };
  const lang: ModelOption = { name: "lang", type: "enum", values: ["en", "de"], required: true, default: "en" };
  const transcript: ModelOption = { name: "reference_text", type: "string", required: true };
  const model = { options: [instruct, lang, transcript, text] };
  it("a required option with a default is not forced", () => {
    expect(mustFill(instruct)).toBe(true);
    expect(mustFill(lang)).toBe(false);
    expect(mustFill(text)).toBe(false);
  });
  it("lists what is still empty, leaving out options that have a field of their own", () => {
    expect(shownOptions(model).map((o) => o.name)).toEqual(["instruct", "lang", "negative_prompt"]);
    expect(missingOptions(model, {}).map((o) => o.name)).toEqual(["instruct"]);
    expect(missingOptions(model, { instruct: "   " }).map((o) => o.name)).toEqual(["instruct"]);
    expect(missingOptions(model, { instruct: "calm" })).toEqual([]);
  });
  it("a model without options misses nothing", () => {
    expect(missingOptions({}, {})).toEqual([]);
  });
});

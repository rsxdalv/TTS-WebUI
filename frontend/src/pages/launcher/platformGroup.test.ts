import { describe, expect, it } from "vitest";
import { platformGroup } from "./ExtensionsView";

const e = (kind: "interface" | "decorator", extension_class: string, requires: string[] = []) => ({ kind, extension_class, requires });

describe("platformGroup", () => {
  it("puts an entry where it runs", () => {
    expect(platformGroup(e("interface", "text-to-speech"))).toBe("Python");
    expect(platformGroup(e("interface", "text-to-speech", ["uv"]))).toBe("Python");
    expect(platformGroup(e("interface", "text-to-speech", ["onnx"]))).toBe("ONNX");
    expect(platformGroup(e("interface", "audiocpp"))).toBe("audio.cpp");
    expect(platformGroup(e("interface", "text-to-speech", ["audiocpp"]))).toBe("audio.cpp");
  });
  it("keeps decorators apart, whatever they require", () => {
    expect(platformGroup(e("decorator", "outer"))).toBe("Decorators");
    expect(platformGroup(e("decorator", "outer", ["onnx"]))).toBe("Decorators");
  });
});

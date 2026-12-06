import { describe, expect, it } from "vitest";
import { whyNot, type Privileges } from "./privileges";

const p = (over: Partial<Privileges>): Privileges => ({ mode: "open", allowed: true, control_port: 7999, ...over });

describe("whyNot", () => {
  it("says nothing while the action works here or the answer is not in", () => {
    expect(whyNot(null, "Stopping")).toBe("");
    expect(whyNot(p({}), "Stopping")).toBe("");
  });
  it("names the control port on a blocked port", () => {
    expect(whyNot(p({ mode: "blocked", allowed: false }), "Stopping an engine")).toBe("Stopping an engine is off on this port. It is done on the control port (7999).");
    expect(whyNot(p({ mode: "blocked", allowed: false, control_port: 0 }), "Stopping")).not.toContain("(");
  });
  it("says this computer only otherwise", () => {
    expect(whyNot(p({ mode: "local", allowed: false }), "Updating")).toContain("only available from this computer");
  });
});

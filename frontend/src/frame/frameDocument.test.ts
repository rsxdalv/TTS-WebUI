import { describe, expect, it } from "vitest";
import { FRAME_CSP, FRAME_SDK, MAX_FRAME_HTML, buildFrameDocument } from "./frameDocument";

const theme = { mode: "dark" as const, vars: { "--background": "224 71% 4%", "--evil": "1;}</style><script>x()</script>" } };

describe("buildFrameDocument", () => {
  const doc = buildFrameDocument("<p>hi</p><script>window.n = 1</script>", theme);

  it("puts the policy before anything the author wrote", () => {
    expect(doc.indexOf("Content-Security-Policy")).toBeGreaterThan(-1);
    expect(doc.indexOf("Content-Security-Policy")).toBeLessThan(doc.indexOf("<p>hi</p>"));
    expect(doc.indexOf("Content-Security-Policy")).toBeLessThan(doc.indexOf("<script>"));
    expect(doc.endsWith("<p>hi</p><script>window.n = 1</script>")).toBe(true);
  });
  it("allows no network", () => {
    expect(FRAME_CSP).toContain("default-src 'none'");
    expect(FRAME_CSP).toContain("connect-src 'none'");
    expect(FRAME_CSP).toContain("form-action 'none'");
    expect(FRAME_CSP).toContain("base-uri 'none'");
    // nothing in the policy names a host or a scheme that reaches the network
    expect(FRAME_CSP).not.toMatch(/https?:|\*|ws:/);
  });
  it("cannot be broken out of through a theme value", () => {
    expect(doc).not.toContain("</style><script>x()");
    expect(doc).toContain("--background:224 71% 4%");
  });
  it("refuses a page that is too large", () => {
    expect(() => buildFrameDocument("x".repeat(MAX_FRAME_HTML + 1), theme)).toThrow();
  });
  it("has an SDK that cannot end its own script tag", () => {
    expect(FRAME_SDK.toLowerCase()).not.toContain("</script");
  });
});

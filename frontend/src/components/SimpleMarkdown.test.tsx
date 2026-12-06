import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SimpleMarkdown } from "./SimpleMarkdown";

describe("SimpleMarkdown", () => {
  it("renders bold, headings and lists without the markers", () => {
    const html = renderToStaticMarkup(
      <SimpleMarkdown text={"**Total Log Files:** 3\n### ❌ Errors Found:\n- one\n\n# 📦 Pip Logs Summary"} />
    );
    expect(html).toContain("<strong>Total Log Files:</strong>");
    expect(html).not.toContain("**");
    expect(html).not.toContain("###");
    expect(html).toContain("❌ Errors Found:");
    expect(html).toContain("one");
    expect(html).toContain("📦 Pip Logs Summary");
  });
  it("renders http(s) links, and only those", () => {
    const html = renderToStaticMarkup(
      <SimpleMarkdown
        text={
          "see [Installation instructions](https://example.com/guide.md#installation) or `[Kokoro](/kOk/)` or [x](javascript:alert(1)) or [y](/relative)"
        }
      />
    );
    expect(html).toContain(
      '<a href="https://example.com/guide.md#installation" target="_blank" rel="noopener noreferrer"'
    );
    expect(html).toContain(">Installation instructions</a>");
    // code spans keep their brackets; other targets are not made into links
    expect(html).toContain("<code");
    expect(html).toContain("[Kokoro](/kOk/)");
    expect(html).toContain("[x](javascript:alert(1))");
    expect(html).toContain("[y](/relative)");
    expect(html.match(/<a /g)).toHaveLength(1);
  });
  it("leaves a lone ** alone", () => {
    expect(renderToStaticMarkup(<SimpleMarkdown text="a ** b" />)).toContain("a ** b");
  });
});

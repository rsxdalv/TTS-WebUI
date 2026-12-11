import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AddOnCard } from "./AddOnCard";

const addOn = { id: "hello", name: "Hello add-on", dir: "extensions-ui/hello", entry: "index.js", host_api: 1, build: "abc" };

const render = (props: Partial<Parameters<typeof AddOnCard>[0]> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AddOnCard addOn={addOn} manifest="ok" pages={[]} disabled={false} why="" onRemove={() => {}} {...props} />
    </MemoryRouter>,
  );

describe("AddOnCard", () => {
  it("shows a loaded add-on with a button to each of its pages", () => {
    const html = render({
      module: { id: "hello", name: "Hello add-on", state: "loaded", pages: ["/ext/hello/*"] },
      pages: [{ path: "/ext/hello/*", title: "Hello" }],
    });
    expect(html).toContain(">Loaded<");
    expect(html).toContain('href="/ext/hello"');
    expect(html).toContain("extensions-ui/hello");
  });

  it("says why it is not loaded on the control port", () => {
    expect(render({ manifest: "blocked" })).toContain("Not loaded here");
  });

  it("shows the problem of one that is not served", () => {
    const html = render({ addOn: { ...addOn, problem: "no entry file" } });
    expect(html).toContain("Not served");
    expect(html).toContain("no entry file");
  });

  it("disables Remove with the reason where it is not allowed", () => {
    const html = render({ disabled: true, why: "off on this port" });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*title="off on this port"/);
  });
});

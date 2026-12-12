import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ext } from "./extensions/types";
import { ExtensionsView, type ExtensionsScope } from "./ExtensionsView";

const store = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("./extensions/useExtensions", () => ({ useExtensions: () => store.current }));

const ext = (name: string, more: Partial<Ext> = {}): Ext => ({
  package_name: `tts_webui_extension.${name}`,
  name,
  description: `${name} speaks`,
  website: "",
  extension_class: "text-to-speech",
  kind: "interface",
  proxy: "native",
  builtin: false,
  installed: false,
  disabled: false,
  can_be_disabled: false,
  requires: [],
  requirements_state: [],
  ...more,
});

const entries = [
  ext("Alpha", { installed: true, requires: ["uv"], requirements_state: [{ name: "uv", kind: "platform", state: "ready", via: "uv" }] }),
  ext("Beta"),
  ext("Gamma"),
  ext("Delta", { requires: ["uv"], requirements_state: [{ name: "uv", kind: "platform", state: "missing", would: "would install uv" }] }),
  ext("uv platform", { kind: "platform", package_name: "uv", installed: true }),
];

const render = (canManage: boolean, scope: ExtensionsScope = "extensions") => {
  store.current = {
    data: { extensions: entries, app_running: false, platform: "uv", platform_ready: true },
    error: "",
    entries,
    audioCpp: null,
    canManage,
    manageUrl: canManage ? "" : "http://127.0.0.1:7999/extensions/catalog",
    busy: null,
    reload: () => {},
    installsAudio: () => false,
    log: [],
    steps: [],
    ask: null,
  };
  return renderToStaticMarkup(
    <MemoryRouter>
      <ExtensionsView scope={scope} />
    </MemoryRouter>,
  );
};

const count = (html: string, text: string) => html.split(text).length - 1;

beforeEach(() => {
  store.current = {};
});

describe("ExtensionsView", () => {
  it("lists the top rows of a group, installed first, with Show more", () => {
    const html = render(true);
    expect(html).toContain('data-testid="group-Python"');
    expect(html).toContain("1 installed of 4");
    expect(html.indexOf("Alpha")).toBeLessThan(html.indexOf("Beta"));
    expect(html).toContain("Show 1 more");
  });

  it("draws the same rows on both ports, disabled and explained once where nothing can change", () => {
    const manage = render(true);
    const browse = render(false);
    expect(count(browse, "<h3")).toBe(count(manage, "<h3"));
    expect(count(browse, ">Install</button>")).toBe(count(manage, ">Install</button>"));
    expect(count(manage, 'data-testid="read-only-notice"')).toBe(0);
    expect(count(browse, 'data-testid="read-only-notice"')).toBe(1);
  });

  it("says what is missing on the row, and keeps met requirements in Details", () => {
    const html = render(true);
    expect(html).toContain("Needs uv: would install uv");
    expect(html).not.toContain("Needs uv (uv)");
  });

  it("keeps the disk and the system checks on the Platforms page off the control port, disabled", () => {
    const html = render(false, "platforms");
    expect(html).toContain("uv platform");
    expect(html).toContain("Wheel cache");
    expect(html).toContain("System checks");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Clear cache/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Run checks/);
  });
});

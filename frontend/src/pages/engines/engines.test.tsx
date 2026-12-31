import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Ext } from "../launcher/extensions/types";
import EnginesPage from "./index";

const store = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("../launcher/extensions/useExtensions", () => ({ useExtensions: () => store.current }));
vi.mock("../../components/Template", () => ({ Template: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

const needsUV = { requires: ["uv"], requirements_state: [{ name: "uv", kind: "platform" as const, state: "missing" as const, would: "install the uv platform", installable: true }] };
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
  ...needsUV,
  ...more,
});

const entries = [
  ext("Python", { kind: "platform", proxy: "", package_name: "uv", requires: [], requirements_state: [] }),
  ext("Chatterbox"),
  ext("Kitten", { installed: true }),
  ext("In-process tab", { proxy: "" }),
];

const render = () => {
  store.current = { data: { extensions: entries }, error: "", entries, audioCpp: null, canManage: true, manageUrl: "", busy: null, installsAudio: () => false, log: [], steps: [], ask: null };
  return renderToStaticMarkup(
    <MemoryRouter>
      <EnginesPage />
    </MemoryRouter>,
  );
};

const section = (html: string, id: string) => html.split(`data-testid="${id}"`)[1].split("</section>")[0];

describe("the Python engines page", () => {
  it("offers Python itself, then the engines by whether they are installed", () => {
    const html = render();
    expect(section(html, "python-platform")).toContain(">Install</button>");
    expect(section(html, "installed-engines")).toContain("Kitten");
    expect(section(html, "available-engines")).toContain("Chatterbox");
    expect(section(html, "available-engines")).toContain(">Install</button>");
    expect(html).not.toContain("In-process tab");
  });

  it("does not repeat on every engine that Python comes with it", () => {
    expect(section(render(), "available-engines")).not.toContain("Needs uv:");
  });
});

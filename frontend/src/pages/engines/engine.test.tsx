import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackendState, PortKind } from "../../zero-gradio/useBackend";
import type { EngineAnswer } from "../../zero-gradio/useEngineAnswer";
import EnginePage from "./engine";

const PKG = "tts_webui_extension.chatterbox";

const now = vi.hoisted(() => ({
  port: "control" as PortKind,
  gradio: { kind: "down" } as BackendState,
  shim: { kind: "down" } as BackendState,
  answer: null as EngineAnswer | null,
  url: "",
}));
vi.mock("../../zero-gradio/useBackend", async (original) => ({
  ...(await original<typeof import("../../zero-gradio/useBackend")>()),
  usePortKind: () => now.port,
  useBackend: (_pkg: string, which: "gradio" | "shim") => now[which],
}));
vi.mock("../../zero-gradio/useEngineAnswer", () => ({ useEngineAnswer: () => now.answer }));
vi.mock("../../zero-gradio/useEngineDef", () => ({ useEngineDef: () => ({ def: { id: PKG, title: "Chatterbox", pkg: PKG }, loading: false }) }));
vi.mock("../../zero-gradio/useNormalUrl", () => ({ useNormalUrl: (on: boolean) => (on ? now.url : "") }));
vi.mock("../../ext-pages/ExtPage", () => ({ useExtPages: () => ({ state: "ok", pages: [] }) }));
vi.mock("../launcher/extensions", () => ({ useExtensions: () => ({ entries: [], data: null }), OperationDialog: () => null }));
vi.mock("../../components/Template", () => ({ Template: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("../../components/DefaultModels", () => ({ DefaultModelsHint: () => null }));

const URL_ON_NORMAL = "http://127.0.0.1:7770/python/chatterbox?stage=classic";
const answer = (state: EngineAnswer["state"]): EngineAnswer => ({ state, ui_stage: "classic" });
const elsewhere: BackendState = { kind: "elsewhere" };

const render = () =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/python/chatterbox?stage=classic"]}>
      <Routes>
        <Route path="/python/:slug" element={<EnginePage />} />
      </Routes>
    </MemoryRouter>,
  );
/** The card under the header bar: what the page says about the engine and its view. */
const card = (html: string) => html.split('data-testid="stage-reason"')[1] ?? "";

beforeEach(() => {
  Object.assign(now, { port: "control", gradio: { kind: "down" }, shim: { kind: "down" }, answer: answer("stopped"), url: URL_ON_NORMAL });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal("window", { location: { search: "?stage=classic", origin: "http://127.0.0.1:7999" } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the engine page on the control port", () => {
  it("says a running engine is running, and links to the same page on the normal port", () => {
    Object.assign(now, { gradio: elsewhere, answer: answer("ready") });
    const html = render();
    // the Lite tab's tooltip may say the shim is not running: it is not
    expect(html).not.toContain("The Gradio engine is not running");
    expect(card(html)).not.toContain("not running");
    expect(card(html)).toContain("Chatterbox is running");
    expect(card(html)).toContain(`href="${URL_ON_NORMAL}"`);
    expect(card(html)).toContain("127.0.0.1:7770");
    expect(card(html)).not.toContain("Start Chatterbox");
    expect(html).toContain('aria-label="Chatterbox is running"');
    expect(html).not.toContain("<iframe");
  });

  it("does so when only the other process runs, or only the page's poll has seen it", () => {
    for (const state of [
      { shim: elsewhere, answer: answer("ready") },
      { gradio: elsewhere, answer: null },
      { answer: answer("ready") },
    ]) {
      Object.assign(now, { gradio: { kind: "down" }, shim: { kind: "down" } }, state);
      const html = render();
      expect(card(html)).toContain("Chatterbox is running");
      expect(card(html)).not.toContain("not running");
    }
  });

  it("claims nothing before it has asked", () => {
    Object.assign(now, { port: "unknown", gradio: { kind: "checking" }, shim: { kind: "checking" }, answer: null });
    const html = render();
    expect(html).not.toContain("not running");
    expect(card(html)).toContain("Checking Chatterbox…");
    expect(card(html)).not.toContain("Start Chatterbox");
    expect(html).toContain('aria-label="Chatterbox is checking"');
  });

  it("offers Start for a stopped engine, and says where its page opens", () => {
    const html = render();
    expect(card(html)).toContain("Chatterbox is not running");
    expect(card(html)).toContain("This is the control port");
    expect(card(html)).toContain("Start Chatterbox");
    expect(card(html)).toContain(`href="${URL_ON_NORMAL}"`);
  });

  it("shows no link until the normal port's address is known", () => {
    Object.assign(now, { gradio: elsewhere, answer: answer("ready"), url: "" });
    expect(card(render())).not.toContain("<a ");
  });
});

describe("the engine page on the normal port", () => {
  it("is as before: a stopped engine is not running, with no word of another port", () => {
    now.port = "app";
    const html = render();
    expect(card(html)).toContain("Chatterbox is not running");
    expect(card(html)).toContain("The Gradio engine is not running.");
    expect(card(html)).toContain("Start Chatterbox");
    expect(html).not.toContain("control port");
  });
});

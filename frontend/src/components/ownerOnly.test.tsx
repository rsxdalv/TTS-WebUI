import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Privileges } from "../functions/privileges";
import AssistantPage from "../pages/assistant";
import ApiConfigPage from "../pages/tools/_api_config";
import OpenAITTSApiPage from "../pages/tools/openai_tts_api";
import { MiniMaxKeyCard } from "./MiniMaxKeyCard";
import { AssistantSettings } from "./settings/AssistantSettings";
import { LogsSettings } from "./settings/LogsSettings";
import { STORAGE_PAGES, StorageSettings } from "./settings/StorageSettings";

const answer = vi.fn<() => Privileges>();
vi.mock("../functions/privileges", async (original) => ({
  ...(await original<typeof import("../functions/privileges")>()),
  usePrivileges: () => answer(),
  usePrivilegesAnswer: () => ({ privileges: answer() }),
}));

// What the server answers each of them (react_ui_backend/privileged.go).
const visitor: Privileges = { mode: "blocked", allowed: false, control_port: 0, visitor: true };
const owner: Privileges = { mode: "blocked", allowed: false, control_port: 7999 };

describe("the pages about the owner's machine, on a share link", () => {
  it("shows a notice instead: no form, button or refusal", () => {
    const pages = [
      <LogsSettings />,
      <StorageSettings />,
      ...STORAGE_PAGES.map((p) => <>{p.render()}</>),
      <OpenAITTSApiPage />,
      <ApiConfigPage />,
      <AssistantSettings />,
    ];
    answer.mockReturnValue(visitor);
    for (const page of pages) {
      const html = renderToStaticMarkup(page);
      expect(html).toContain("You are on a shared link. Only the person running this app can see");
      expect(html).not.toContain("<button");
      expect(html).not.toContain("<input");
    }
    // The Assistant page keeps the app's frame, sidebar buttons and all.
    const assistant = renderToStaticMarkup(
      <MemoryRouter>
        <AssistantPage />
      </MemoryRouter>,
    );
    expect(assistant).toContain("Only the person running this app can see and use its assistant.");
    expect(assistant).not.toContain("<textarea");
    answer.mockReturnValue(owner);
    expect(renderToStaticMarkup(<LogsSettings />)).toContain("Select a log file");
    expect(renderToStaticMarkup(<StorageSettings />)).toContain("What is stored on disk");
    expect(renderToStaticMarkup(<OpenAITTSApiPage />)).toContain("Start the API");
  });

  it("offers no MiniMax key form", () => {
    answer.mockReturnValue(visitor);
    const html = renderToStaticMarkup(<MiniMaxKeyCard />);
    expect(html).toContain("You are on a shared link");
    expect(html).not.toContain("<input");
    answer.mockReturnValue(owner);
    expect(renderToStaticMarkup(<MiniMaxKeyCard />)).toContain("API host");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { whyNot, type Privileges } from "../functions/privileges";
import { noticesSettled, registeredNotices } from "./notices/registry";
import { PrivilegeNotice } from "./PrivilegeNotice";
import { ServerSettings } from "./settings/ServerSettings";
import { SharingSettings } from "./settings/SharingSettings";
import { SharedLinkBanner } from "./SharedLinkBanner";

const answer = vi.fn<() => Privileges>();
vi.mock("../functions/privileges", async (original) => ({
  ...(await original<typeof import("../functions/privileges")>()),
  usePrivileges: () => answer(),
  usePrivilegesAnswer: () => ({ privileges: answer() }),
}));

// The tests run without a browser; a control-port link is built from the page's address.
vi.stubGlobal("window", { location: { protocol: "http:", hostname: "localhost", pathname: "/settings/sharing" } });

// What the server answers each of them (react_ui_backend/privileged.go).
const visitor: Privileges = { mode: "blocked", allowed: false, control_port: 0, visitor: true };
const owner: Privileges = { mode: "blocked", allowed: false, control_port: 7999 };

describe("on a share link", () => {
  it("says so, on every page and on Sharing, with no control port to go to", () => {
    answer.mockReturnValue(visitor);
    for (const html of [
      renderToStaticMarkup(<SharedLinkBanner />),
      renderToStaticMarkup(<SharingSettings />),
    ]) {
      expect(html).toContain("You are on a shared link");
      expect(html).not.toContain("control port");
      expect(html).not.toContain("<a ");
    }
  });

  it("says why something is off without pointing anywhere", () => {
    const html = renderToStaticMarkup(<PrivilegeNotice privileges={visitor} what="Updating" />);
    expect(html).toContain("Updating is not available through a share link.");
    expect(html).not.toContain("control port");
    expect(whyNot(visitor, "Updating")).toBe("Updating is not available through a share link.");
  });

  it("tells them the server settings are the owner's, with no form and no error", () => {
    answer.mockReturnValue(visitor);
    const html = renderToStaticMarkup(<ServerSettings />);
    expect(html).toContain("You are on a shared link");
    expect(html).not.toContain("config.json");
    expect(html).not.toContain("control port");
    expect(html).not.toContain("<button");
    answer.mockReturnValue(owner);
    expect(renderToStaticMarkup(<ServerSettings />)).toContain("config.json");
  });

  it("registers no welcome notice when the settings are refused", async () => {
    const refused = vi.fn(async () => new Response('{"error":"refused"}', { status: 403 }));
    vi.stubGlobal("fetch", refused);
    await import("./notices/setup/setupNotice");
    await noticesSettled();
    expect(refused).toHaveBeenCalledWith("/api/go-data/server-settings");
    expect(registeredNotices()).toEqual([]);
  });

  it("changes nothing for the person who runs the app", () => {
    answer.mockReturnValue(owner);
    expect(renderToStaticMarkup(<SharedLinkBanner />)).toBe("");
    expect(renderToStaticMarkup(<SharingSettings />)).not.toContain("shared link");
  });
});

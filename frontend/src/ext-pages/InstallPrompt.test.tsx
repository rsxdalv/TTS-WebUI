import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InstallPrompt } from "./ExtPagesManager";
import { judgePreview, type PreviewAnswer } from "./manage";
import { previewSubject } from "./preview";

const pv: PreviewAnswer = {
  ok: false,
  problems: ["the folder is not a page"],
  has_logic: true,
  record: {
    id: "x",
    ext: { speak: { url: "/api/go-data/audiocpp/speech", method: "POST" }, status: { url: "/api/go-data/audiocpp/status", method: "GET" } },
    permissions: { host: ["history.add"], logic: ["ext.call"] },
  },
};

describe("InstallPrompt", () => {
  it("lists every permission open, without a click", () => {
    const html = renderToStaticMarkup(<InstallPrompt verdict={judgePreview(pv)} subject={previewSubject(pv)} busy={false} onInstall={() => {}} />);
    for (const word of ["/api/go-data/audiocpp/speech", "/api/go-data/audiocpp/status", "ext:speak", "ext:status", "host:history.add", "Run its own code", "ext.call", "the folder is not a page"])
      expect(html).toContain(word);
    expect(html).toContain("none of it is allowed");
    expect(html).not.toContain("Install with these permissions");
  });
});

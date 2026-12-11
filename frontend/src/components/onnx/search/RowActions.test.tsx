import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { RowActions } from "./RowActions";
import type { Entry, RowContext } from "./types";

const entry = { name: "a.tar.bz2", title: "Amy", origin: "sherpa-onnx", runnable: true } as unknown as Entry;
const ctx = { installed: {}, privileges: null, installing: false } as unknown as RowContext;

const render = (e: Entry, c: RowContext = ctx) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <table>
        <tbody>
          <tr>
            <RowActions entry={e} ctx={c} />
          </tr>
        </tbody>
      </table>
    </MemoryRouter>,
  );

describe("RowActions", () => {
  it("draws named icon buttons with no visible labels", () => {
    const html = render(entry);
    expect(html).toContain('aria-label="Install Amy"');
    expect(html).toContain('aria-label="Code snippet for Amy"');
    expect(html).not.toContain("Pin snippet");
    expect(html).not.toContain(">Install<");
  });

  it("lists the files of a Hugging Face repository", () => {
    const html = render({ ...entry, origin: "huggingface", runnable: false });
    expect(html).toContain('aria-label="Files of Amy"');
    expect(html).not.toContain("Install Amy");
  });

  it("says why Install is off", () => {
    const html = render(entry, { ...ctx, privileges: { allowed: false } } as unknown as RowContext);
    expect(html).toContain('title="Installing is done on the control port"');
    expect(html).toContain("disabled");
  });
});

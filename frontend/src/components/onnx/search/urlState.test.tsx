import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { initialFilters } from "./filterState";
import { parseSearch, useSearchState, writeSearch } from "./urlState";

describe("the search in the address", () => {
  it("leaves the defaults out", () => {
    expect(writeSearch(parseSearch(new URLSearchParams())).toString()).toBe("");
  });

  it("round-trips every filter, the page and its size", () => {
    const state = {
      filters: {
        ...initialFilters,
        q: "whisper small",
        task: "stt",
        origin: "o",
        family: "f",
        lang: "en",
        license: "mit",
        licenseKnown: !initialFilters.licenseKnown,
        precision: "int8",
        streaming: "offline",
        minMb: "50",
        maxMb: "200",
        sort: "-size",
        live: !initialFilters.live,
        runnable: !initialFilters.runnable,
        stack: !initialFilters.stack,
      },
      page: 2,
      pageSize: 50,
    };
    expect(parseSearch(writeSearch(state))).toEqual(state);
  });

  it("ignores values it cannot read", () => {
    const state = parseSearch(new URLSearchParams("page=-3&per_page=7&min_mb=x&runnable=maybe&sort=%3Cb"));
    expect(state).toEqual(parseSearch(new URLSearchParams()));
  });

  it("keeps parameters that are not the search's", () => {
    const current = new URLSearchParams("other=1&q=old&page=4");
    const state = parseSearch(new URLSearchParams("task=tts"));
    expect(writeSearch(state, current).toString()).toBe("other=1&task=tts");
  });

  it("opens on the search of the address", () => {
    const Probe = () => {
      const { filters, page, pageSize } = useSearchState();
      return <>{`${filters.q} ${page} ${pageSize}`}</>;
    };
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/onnx-search?q=vits&page=3&per_page=100"]}>
        <Probe />
      </MemoryRouter>,
    );
    expect(html).toBe("vits 2 100");
  });
});

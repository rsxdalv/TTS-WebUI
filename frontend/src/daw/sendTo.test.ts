import { beforeEach, describe, expect, it, vi } from "vitest";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("@/shims/router", () => ({ default: { push } }));

import { PENDING_KEY, nameFromUrl, sendToDaw, takePendingAudio } from "./sendTo";

function fakeStorage(throws = false) {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => {
      if (throws) throw new Error("denied");
      return data.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (throws) throw new Error("denied");
      data.set(k, v);
    },
    removeItem: (k: string) => {
      if (throws) throw new Error("denied");
      data.delete(k);
    },
  };
}

function useStorage(storage: ReturnType<typeof fakeStorage>) {
  vi.stubGlobal("window", { sessionStorage: storage });
}

describe("Send to DAW", () => {
  beforeEach(() => {
    push.mockClear();
    useStorage(fakeStorage());
  });

  it("queues several sends and clears them on take", () => {
    sendToDaw("/file-input-cache/a%20b.wav");
    sendToDaw("/outputs/x/x.ogg", "Take");
    expect(push).toHaveBeenLastCalledWith("/tools/daw");
    expect(takePendingAudio()).toEqual([
      { url: "/file-input-cache/a%20b.wav", name: "a b.wav" },
      { url: "/outputs/x/x.ogg", name: "Take" },
    ]);
    expect(takePendingAudio()).toEqual([]);
  });

  it("ignores an empty url", () => {
    sendToDaw("");
    expect(push).not.toHaveBeenCalled();
    expect(takePendingAudio()).toEqual([]);
  });

  it("drops damaged stored data", () => {
    const s = fakeStorage();
    s.setItem(PENDING_KEY, JSON.stringify([{ url: "ok.wav" }, { url: 3 }, null, "x"]));
    useStorage(s);
    expect(takePendingAudio()).toEqual([{ url: "ok.wav" }]);
    s.setItem(PENDING_KEY, "{not json");
    expect(takePendingAudio()).toEqual([]);
  });

  it("is safe when storage throws", () => {
    useStorage(fakeStorage(true));
    expect(() => sendToDaw("a.wav")).not.toThrow();
    expect(push).toHaveBeenCalledWith("/tools/daw");
    expect(takePendingAudio()).toEqual([]);
  });

  it("names a clip from the url", () => {
    expect(nameFromUrl("http://h/a/b%20c.wav?x=1#t")).toBe("b c.wav");
    expect(nameFromUrl("")).toBeUndefined();
  });
});

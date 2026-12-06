import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DawApiError, audioRefFromUrl, audioUrl, deleteProject, exportToHistory, getProject, listProjects,
  newProjectId, saveProject, uploadAudio,
} from "./api";
import type { ProjectDoc } from "./types";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function mockFetch(res: Response) {
  const f = vi.fn().mockResolvedValue(res);
  vi.stubGlobal("fetch", f);
  return f;
}

afterEach(() => vi.unstubAllGlobals());

describe("newProjectId", () => {
  it("matches the server's id rule and differs between calls", () => {
    const a = newProjectId();
    expect(a).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
    expect(newProjectId()).not.toBe(a);
  });
});

describe("audioUrl / audioRefFromUrl", () => {
  it("round-trips, including an absolute URL and odd characters", () => {
    const url = audioUrl("p1-abc", "1a2b3c4d-my song.wav");
    expect(url).toBe("/api/daw/projects/p1-abc/audio/1a2b3c4d-my%20song.wav");
    expect(audioRefFromUrl(url)).toEqual({ projectId: "p1-abc", audioRef: "1a2b3c4d-my song.wav" });
    expect(audioRefFromUrl("http://127.0.0.1:3002" + url + "?x=1")).toEqual({
      projectId: "p1-abc",
      audioRef: "1a2b3c4d-my song.wav",
    });
  });
  it("returns null for other URLs", () => {
    expect(audioRefFromUrl("/file-input-cache/a.wav")).toBeNull();
    expect(audioRefFromUrl("/api/daw/projects/p1/audio/")).toBeNull();
    expect(audioRefFromUrl("blob:http://x/1")).toBeNull();
  });
});

describe("requests", () => {
  it("listProjects unwraps the list", async () => {
    const f = mockFetch(json({ projects: [{ id: "a" }] }));
    expect(await listProjects()).toEqual([{ id: "a" }]);
    expect(f.mock.calls[0][0]).toBe("/api/daw/projects");
  });

  it("getProject encodes the id", async () => {
    const f = mockFetch(json({ id: "a b" }));
    await getProject("a b");
    expect(f.mock.calls[0][0]).toBe("/api/daw/projects/a%20b");
  });

  it("saveProject PUTs the document as JSON", async () => {
    const f = mockFetch(json({ id: "p1", updatedAt: "t" }));
    const doc = { id: "p1", name: "x" } as unknown as ProjectDoc;
    expect(await saveProject(doc)).toEqual({ id: "p1", updatedAt: "t" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("/api/daw/projects/p1");
    expect(init.method).toBe("PUT");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual(doc);
  });

  it("deleteProject sends DELETE", async () => {
    const f = mockFetch(json({ deleted: true }));
    await deleteProject("p1");
    expect(f.mock.calls[0][1].method).toBe("DELETE");
  });

  it("uploadAudio sends a multipart 'file' with the filename", async () => {
    const f = mockFetch(json({ audioRef: "r.wav", name: "a.wav", size: 3 }));
    await uploadAudio("p1", new Blob(["abc"]), "a.wav");
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("/api/daw/projects/p1/audio");
    expect(init.method).toBe("POST");
    const file = (init.body as FormData).get("file") as File;
    expect(file.name).toBe("a.wav");
  });

  it("exportToHistory sends the wav and the meta as JSON", async () => {
    const f = mockFetch(json({ dir: "d" }));
    const meta = { name: "m", projectId: "p1", duration: 1.5, sampleRate: 48000 };
    expect(await exportToHistory(new Blob(["x"]), meta)).toEqual({ dir: "d" });
    const body = f.mock.calls[0][1].body as FormData;
    expect(JSON.parse(body.get("meta") as string)).toEqual(meta);
    expect(body.get("file")).toBeInstanceOf(Blob);
  });
});

describe("errors", () => {
  it("uses the server's error text and status", async () => {
    mockFetch(json({ error: "project not found" }, 404));
    const err = await getProject("nope").catch((e) => e);
    expect(err).toBeInstanceOf(DawApiError);
    expect(err.status).toBe(404);
    expect(err.message).toBe("project not found");
  });

  it("falls back to the status line when the body is not JSON", async () => {
    mockFetch(new Response("boom", { status: 502, statusText: "Bad Gateway" }));
    const err = await listProjects().catch((e) => e);
    expect(err.status).toBe(502);
    expect(err.message).toContain("502");
  });

  it("maps a network failure to status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = await listProjects().catch((e) => e);
    expect(err).toBeInstanceOf(DawApiError);
    expect(err.status).toBe(0);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { HOST_API, HOST_BUILD, hostApiFor, pageForPath, resetRegistry, snapshot } from "./registry";
import { ManifestError, loadAll, loadModule, registerOf, type LoaderDeps, type ManifestModule } from "./loader";
import { withExtPages } from "./menu";

const Page = () => null;

const deps = (modules: Record<string, unknown>, list: ManifestModule[], extra: Partial<LoaderDeps> = {}): LoaderDeps => ({
  fetchManifest: async () => ({ modules: list }),
  importModule: async (url) => {
    if (!(url in modules)) throw new Error("404 " + url);
    return modules[url];
  },
  addStylesheet: vi.fn(),
  ...extra,
});

const mod = (id: string, over: Partial<ManifestModule> = {}): ManifestModule => ({ id, url: `/m/${id}.js`, hostApi: HOST_API, build: HOST_BUILD, ...over });

beforeEach(() => resetRegistry());

describe("registry", () => {
  it("adds a page and takes it away again", () => {
    const off = hostApiFor("a").registerPage({ path: "/ext/a", title: "A", component: Page });
    expect(snapshot().pages.map((p) => p.path)).toEqual(["/ext/a"]);
    off();
    expect(snapshot().pages).toEqual([]);
  });

  it("refuses a path another add-on holds, and /api paths", () => {
    hostApiFor("a").registerPage({ path: "/ext/x", title: "A", component: Page });
    expect(() => hostApiFor("b").registerPage({ path: "/ext/x", title: "B", component: Page })).toThrow(/already belongs to a/);
    expect(() => hostApiFor("b").registerPage({ path: "/api/x", title: "B", component: Page })).toThrow(/under \/api/);
    expect(() => hostApiFor("b").registerPage({ path: "x", title: "B", component: Page })).toThrow(/must start with \//);
  });

  it("matches a page by path, a trailing slash and a /* prefix", () => {
    hostApiFor("a").registerPage({ path: "/ext/a", title: "A", component: Page });
    hostApiFor("a").registerPage({ path: "/ext/tree/*", title: "T", component: Page });
    const pages = snapshot().pages;
    expect(pageForPath(pages, "/ext/a")?.title).toBe("A");
    expect(pageForPath(pages, "/ext/a/")?.title).toBe("A");
    expect(pageForPath(pages, "/ext/tree/deep/er")?.title).toBe("T");
    expect(pageForPath(pages, "/ext/other")).toBeUndefined();
  });
});

describe("loader", () => {
  it("registerOf takes register, a default function or a default object", () => {
    const f = () => {};
    expect(registerOf({ register: f })).toBe(f);
    expect(registerOf({ default: f })).toBe(f);
    expect(typeof registerOf({ default: { register: f } })).toBe("function");
    expect(registerOf({})).toBeUndefined();
  });

  it("loads a module: it registers its page and adds its stylesheet", async () => {
    const d = deps(
      { "/m/a.js": { register: (h: any) => h.registerPage({ path: "/ext/a", title: "A", component: Page }) } },
      [mod("a", { css: ["/m/a.css"] })]
    );
    const [s] = await loadAll(d);
    expect(s.state).toBe("loaded");
    expect(snapshot().pages[0].path).toBe("/ext/a");
    expect(d.addStylesheet).toHaveBeenCalledWith("a", "/m/a.css");
  });

  it("a module built for another host API is not loaded", async () => {
    const importModule = vi.fn();
    const s = await loadModule(mod("a", { hostApi: HOST_API + 1 }), deps({}, [], { importModule }));
    expect(s.state).toBe("incompatible");
    expect(s.message).toMatch(/host API/);
    expect(importModule).not.toHaveBeenCalled();
  });

  it("a build mismatch loads with a note, unless strict", async () => {
    const modules = { "/m/a.js": { register: () => {} } };
    const loose = await loadModule(mod("a", { build: "other" }), deps(modules, []));
    expect(loose.state).toBe("loaded");
    expect(loose.message).toMatch(/built for build other/);
    resetRegistry();
    const strict = await loadModule(mod("a", { build: "other" }), deps(modules, [], { strictBuild: true }));
    expect(strict.state).toBe("incompatible");
  });

  it("one failing module does not stop the others, and leaves no page behind", async () => {
    const d = deps(
      {
        "/m/bad.js": {
          register: (h: any) => {
            h.registerPage({ path: "/ext/bad", title: "Bad", component: Page });
            throw new Error("boom");
          },
        },
        "/m/good.js": { register: (h: any) => h.registerPage({ path: "/ext/good", title: "Good", component: Page }) },
        "/m/none.js": {},
      },
      [mod("bad"), mod("good"), mod("none"), mod("gone")]
    );
    const all = await loadAll(d);
    const by = Object.fromEntries(all.map((s) => [s.id, s]));
    expect(by.bad.state).toBe("failed");
    expect(by.bad.message).toBe("boom");
    expect(by.none.message).toMatch(/no register/);
    expect(by.gone.state).toBe("failed");
    expect(by.good.state).toBe("loaded");
    expect(snapshot().pages.map((p) => p.path)).toEqual(["/ext/good"]);
  });

  it("no manifest route means no add-ons", async () => {
    const d = deps({}, [], {
      fetchManifest: async () => {
        throw new Error("404");
      },
    });
    expect(await loadAll(d)).toEqual([]);
    expect(snapshot().manifest).toBe("none");
  });

  it("a 403 on the manifest is the control port keeping add-ons off: no add-ons, and the page can say why", async () => {
    const d = deps({}, [], {
      fetchManifest: async () => {
        throw new ManifestError(403);
      },
    });
    expect(await loadAll(d)).toEqual([]);
    expect(snapshot().manifest).toBe("blocked");
  });

  it("an answered manifest is ok, and pending until then", async () => {
    expect(snapshot().manifest).toBe("pending");
    await loadAll(deps({}, []));
    expect(snapshot().manifest).toBe("ok");
  });
});

describe("menu", () => {
  const routes = [
    { href: "/tools", text: "Tools", subroutes: [{ href: "/tools/a", text: "A" }] },
    { href: "/x", text: "X" },
  ];
  it("puts an entry under its group, else at the end, and ignores pages without nav", () => {
    const mk = (path: string, nav?: { label: string; group?: string }) => ({ path, title: path, component: Page, nav });
    const out = withExtPages(routes, [
      mk("/ext/a", { label: "Hello", group: "Tools" }),
      mk("/ext/b", { label: "Loose" }),
      mk("/ext/c", { label: "Lost", group: "No such group" }),
      mk("/ext/d"),
    ]);
    expect(out[0].subroutes?.map((r) => r.text)).toEqual(["A", "Hello"]);
    expect(out.slice(2).map((r) => r.text)).toEqual(["Loose", "Lost"]);
    expect(withExtPages(routes, [])).toBe(routes);
  });
});

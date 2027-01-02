// The whole "Gradio frontend" in one file: read a /config, keep component state,
// run the event wiring (click -> call -> outputs -> then ...) against the call API.
// Works on the real Gradio 5 /config and on the shim's: only the fields below are used.

import { fileUrl } from "./files";

export type Comp = { id: number; type: string; props: Record<string, any> };
export type Node = { id: number; children?: Node[] };
export type Dep = {
  id: number;
  api_name: string | null;
  targets: [number | null, string][];
  inputs: number[];
  outputs: number[];
  trigger_after: number | null;
  trigger_only_on_success?: boolean;
  backend_fn?: boolean;
};
export type Config = {
  version: string;
  title?: string;
  components: Comp[];
  layout: Node;
  dependencies: Dep[];
};

/** What a `file` component holds and the call API takes: Gradio's FileData. */
export type FileData = { path: string; url?: string; orig_name?: string; size?: number; mime_type?: string | null; meta: { _type: "gradio.FileData" } };

export type WireEntry = { t: number; api: string; kind: string; text: string };
export type Toast = { id: number; level: string; message: string };

export class Engine {
  config!: Config;
  base: string;
  values = new Map<number, any>();
  overrides = new Map<number, Record<string, any>>(); // props changed by handlers ({"__type__":"update"})
  busy = new Set<number>(); // dependency ids running
  started = new Map<number, number>(); // when each of them started (Date.now)
  progress = new Map<number, { fraction: number | null; desc: string | null }>();
  wire: WireEntry[] = [];
  toasts: Toast[] = [];
  errors: string[] = [];
  private listeners = new Set<() => void>();
  private version = 0;
  private comps = new Map<number, Comp>();

  constructor(base: string) {
    this.base = base;
  }

  async load() {
    const r = await fetch(`${this.base}/config`);
    if (!r.ok) throw new Error(`${this.base}/config: ${r.status}`);
    this.config = await r.json();
    for (const c of this.config.components) {
      this.comps.set(c.id, c);
      if ("value" in c.props && c.props.value != null) this.values.set(c.id, c.props.value);
      else if (c.type === "textbox") this.values.set(c.id, ""); // an empty Gradio textbox sends "" not null
      else if (c.type === "checkboxgroup") this.values.set(c.id, []); // and an empty group sends [] not null
    }
    this.bump();
  }

  comp = (id: number) => this.comps.get(id)!;
  /** A `gr.State` is in a dependency's inputs and outputs: the call has a placeholder for it and the answer a null, the backend keeps the value. */
  private isState = (id: number) => this.comps.get(id)?.type === "state";
  prop = (id: number, name: string) => {
    const o = this.overrides.get(id);
    return o && name in o ? o[name] : this.comp(id)?.props[name];
  };

  // useSyncExternalStore plumbing
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  snapshot = () => this.version;
  private bump() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  setValue(id: number, v: any) {
    this.values.set(id, v);
    this.bump();
    // value-changing events (.change / .input) of a user edit
    this.fire(id, "change");
  }

  private timers: ReturnType<typeof setInterval>[] = [];

  /**
   * What Gradio does when a page opens: run the events that fire on `load` (a function given as a component's `value`), and tick
   * the events of a `timer` (what `every=` makes) while it is active. `stop` ends the ticking.
   */
  start() {
    this.stop();
    for (const d of this.config.dependencies) {
      if (d.targets.some(([, ev]) => ev === "load")) void this.run(d);
      for (const [t, ev] of d.targets) {
        if (ev !== "tick" || t == null || this.comp(t)?.type !== "timer") continue;
        const secs = Number(this.prop(t, "value"));
        if (!(secs > 0) || this.prop(t, "active") === false) continue;
        this.timers.push(setInterval(() => !this.busy.has(d.id) && void this.run(d), secs * 1000));
      }
    }
  }

  stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
  }

  fire(compId: number, event: string) {
    for (const d of this.config.dependencies)
      if (d.targets.some(([t, e]) => t === compId && e === event)) void this.run(d);
  }

  private log(api: string, kind: string, text: string) {
    this.wire.push({ t: Date.now(), api, kind, text: text.slice(0, 240) });
    if (this.wire.length > 60) this.wire.shift();
  }

  async run(dep: Dep): Promise<boolean> {
    if (!dep.api_name || !dep.backend_fn) return true;
    this.busy.add(dep.id);
    this.started.set(dep.id, Date.now());
    this.progress.delete(dep.id);
    this.bump();
    const data = dep.inputs.map((i) => (this.isState(i) ? null : this.values.get(i)));
    let ok = true;
    try {
      this.log(dep.api_name, "->", JSON.stringify(data));
      const post = await fetch(`${this.base}/gradio_api/call/${dep.api_name}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ data }),
      });
      if (!post.ok) throw new Error(`call ${dep.api_name}: ${post.status}`);
      const { event_id } = await post.json();
      const res = await fetch(`${this.base}/gradio_api/call/${dep.api_name}/${event_id}`);
      await this.readSSE(res, dep);
    } catch (e: any) {
      ok = false;
      this.errors.push(`${dep.api_name}: ${e.message ?? e}`);
      this.log(dep.api_name, "x", String(e.message ?? e));
    } finally {
      this.busy.delete(dep.id);
      this.progress.delete(dep.id);
      this.bump();
    }
    // `.then` runs after, success or not; `.success` only after a good run
    for (const next of this.config.dependencies)
      if (next.trigger_after === dep.id && (ok || !next.trigger_only_on_success)) await this.run(next);
    return ok;
  }

  private async readSSE(res: Response, dep: Dep) {
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const ev = /^event: (.*)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (!ev || ev === "heartbeat") continue;
        const payload = data ? JSON.parse(data) : null;
        if (ev === "complete") {
          this.log(dep.api_name!, "<-", JSON.stringify(payload));
          this.apply(dep, payload);
          return;
        } else if (ev === "generating") {
          this.apply(dep, payload); // a generator's partial answer: shown now, replaced by the next one and by the last
        } else if (ev === "error") {
          throw new Error(typeof payload === "string" ? payload : JSON.stringify(payload));
        } else if (ev === "progress") {
          this.progress.set(dep.id, payload);
          this.log(dep.api_name!, "~", `${payload.desc ?? ""} ${payload.fraction ?? ""}`);
          this.bump();
        } else if (ev === "info") {
          this.toasts.push({ id: Date.now() + Math.random(), level: payload.level, message: payload.message });
          this.bump();
        }
      }
    }
  }

  private apply(dep: Dep, outs: any[]) {
    dep.outputs.forEach((id, k) => {
      if (this.isState(id)) return; // the answer has a null in its place; the backend holds the value
      const v = outs[k];
      if (v && typeof v === "object" && v.__type__ === "update") {
        const { __type__, value, ...rest } = v;
        this.overrides.set(id, { ...(this.overrides.get(id) ?? {}), ...rest });
        if ("value" in v) this.values.set(id, value);
      } else {
        this.values.set(id, v);
      }
    });
    this.bump();
  }

  /**
   * Sends a file the user picked to the backend (Gradio's own `POST /gradio_api/upload`, which the router passes through)
   * and returns the value a `file` component then holds: the file's FileData, which the call API takes as an input.
   */
  async upload(file: File): Promise<FileData> {
    const form = new FormData();
    form.append("files", file);
    const res = await fetch(`${this.base}/gradio_api/upload`, { method: "POST", body: form });
    if (!res.ok) throw new Error(`upload: ${res.status}`);
    const paths = (await res.json()) as unknown;
    const path = Array.isArray(paths) ? paths[0] : undefined;
    if (typeof path !== "string" || !path) throw new Error("upload: the backend did not name the file it stored");
    return { path, orig_name: file.name, size: file.size, mime_type: file.type || null, meta: { _type: "gradio.FileData" } };
  }

  /** a file reference from the backend, as a URL this page can load */
  fileUrl = (v: any) => fileUrl(this.base, v);

  dismissToast(id: number) {
    this.toasts = this.toasts.filter((t) => t.id !== id);
    this.bump();
  }
}

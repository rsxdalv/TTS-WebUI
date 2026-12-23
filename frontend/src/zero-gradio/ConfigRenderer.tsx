// Maps Gradio component types to the frontend's own primitives (components/ui/*).
// This table IS the "converter": a new Gradio component type = one more entry.
import React, { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SimpleMarkdown } from "@/components/SimpleMarkdown";
import { AudioPlayer } from "@/components/MemoizedWaveSurferPlayer";
import { FolderOpenIcon, RefreshCwIcon, Trash2Icon, type LucideIcon } from "lucide-react";
import type { Config, Engine, FileData, Node } from "./engine";
import { EnhancedAudioInput, audioSources } from "@/components/audio/EnhancedAudioInput";
import { DownloadNotice } from "@/components/DownloadNotice";
import { elapsedText } from "@/functions/gradioProgress";
import { useElapsed } from "@/hooks/useElapsed";

/** Component types the renderer draws. A tab with any other type cannot use the Mirror and Lite stages. */
export const SUPPORTED_TYPES = new Set([
  "row", "column", "group", "form", "accordion", "tabs", "tabitem", "markdown", "textbox", "number",
  "slider", "checkbox", "dropdown", "radio", "button", "iconbutton", "audio", "file", "json", "html", "gallery",
  "image", "video", "checkboxgroup", "label", "code", "colorpicker", "downloadbutton", "dataframe", "dataset", "state",
]);

/** One thing a `gallery` shows: the file, what kind it is, and its caption. */
export type GalleryItem = { file: FileData; kind: "image" | "video"; caption: string };

const isFileData = (v: unknown): v is FileData => !!v && typeof v === "object" && typeof (v as FileData).path === "string";

/**
 * The items of a Gradio `gallery` value. Gradio 5 sends `[{ image: FileData, caption }]` (`video` instead of `image` for a clip);
 * a bare FileData and the older `[FileData, caption]` pair are read too. Anything else (a string, a null) is left out: this page
 * only draws files the backend itself holds.
 */
export const galleryItems = (val: unknown): GalleryItem[] =>
  (Array.isArray(val) ? val : []).flatMap((it): GalleryItem[] => {
    const text = (c: unknown) => (typeof c === "string" ? c : "");
    if (Array.isArray(it) && isFileData(it[0])) return [{ file: it[0], kind: "image", caption: text(it[1]) }];
    if (isFileData(it)) return [{ file: it, kind: /^video\//.test(it.mime_type ?? "") ? "video" : "image", caption: "" }];
    if (it && typeof it === "object") {
      const o = it as { image?: unknown; video?: unknown; caption?: unknown };
      if (isFileData(o.image)) return [{ file: o.image, kind: "image", caption: text(o.caption) }];
      if (isFileData(o.video)) return [{ file: o.video, kind: "video", caption: text(o.caption) }];
    }
    return [];
  });

/**
 * `gradio_iconbutton`'s value is the name of its icon (the extensions use "refresh" and "folder_open"), not a label: the
 * names are Material's, drawn here as lucide icons. A name this table lacks is shown as its text.
 */
const ICON_BUTTONS: Record<string, { icon: LucideIcon; title: string }> = {
  refresh: { icon: RefreshCwIcon, title: "Refresh" },
  folder_open: { icon: FolderOpenIcon, title: "Open folder" },
  delete: { icon: Trash2Icon, title: "Delete" },
};

/** `file_types` of a Gradio file component (".json", or a kind: "audio", "image", "video", "text") as the input's `accept`. */
export const fileAccept = (types: unknown): string | undefined => {
  const list = (Array.isArray(types) ? types : []).filter((t): t is string => typeof t === "string" && /^(\.[A-Za-z0-9]{1,8}|audio|image|video|text)$/.test(t));
  return list.length ? list.map((t) => (t.startsWith(".") ? t : `${t}/*`)).join(",") : undefined;
};

/** The file(s) a `file` component holds, as FileData: one, or a list when the component takes several. */
const filesOf = (val: unknown): FileData[] => (Array.isArray(val) ? val : val ? [val] : []).filter((f): f is FileData => !!f && typeof f === "object" && typeof (f as FileData).path === "string");

/** A `file` component: pick a file, upload it to the backend, hold its FileData. Read-only (an output), it links to the file instead. */
function FileField({ id }: { id: number }) {
  const e = useEngine();
  useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const val = e.values.get(id);
  const files = filesOf(val);
  const multiple = e.prop(id, "file_count") === "multiple";
  const readOnly = e.prop(id, "interactive") === false;
  const nameOf = (f: FileData) => f.orig_name ?? f.path.replace(/\\/g, "/").split("/").pop() ?? f.path;
  return (
    <Field id={id}>
      {readOnly ? (
        files.length ? (
          <ul className="text-sm">
            {files.map((f) => {
              const url = e.fileUrl(f);
              return <li key={f.path}>{url ? <a className="underline" href={url} download={nameOf(f)}>{nameOf(f)}</a> : nameOf(f)}</li>;
            })}
          </ul>
        ) : (
          <div className="rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">no file</div>
        )
      ) : (
        <div className="flex flex-col gap-1.5">
          <Input
            id={`c${id}`}
            type="file"
            accept={fileAccept(e.prop(id, "file_types"))}
            multiple={multiple}
            disabled={busy}
            onChange={async (ev) => {
              const picked = Array.from(ev.target.files ?? []);
              ev.target.value = ""; // the same file can be picked again
              if (!picked.length) return;
              setBusy(true);
              setError("");
              try {
                const sent = await Promise.all((multiple ? picked : picked.slice(0, 1)).map((f) => e.upload(f)));
                e.setValue(id, multiple ? sent : sent[0]);
              } catch (x) {
                setError(x instanceof Error ? x.message : String(x));
              } finally {
                setBusy(false);
              }
            }}
          />
          {files.length ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="min-w-0 truncate">{files.map(nameOf).join(", ")}</span>
              <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => e.setValue(id, null)}>
                Clear
              </Button>
            </div>
          ) : null}
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
      )}
    </Field>
  );
}
/**
 * Does the user give this `audio` its clip? Gradio's own rule: `interactive` when the tab says so; else a component some
 * event reads, or one with no value that no event writes.
 */
export const isAudioInput = (config: Pick<Config, "dependencies">, id: number, interactive: unknown, value: unknown): boolean => {
  if (typeof interactive === "boolean") return interactive;
  if (config.dependencies.some((d) => d.inputs.includes(id))) return true;
  return value == null && !config.dependencies.some((d) => d.outputs.includes(id));
};

/** An `audio` component: the player for an output; upload, record and trim for an input. */
function AudioField({ id }: { id: number }) {
  const e = useEngine();
  useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
  // An uploaded file has a path on the backend but no address to play it from: the browser's own copy is played.
  const [mine, setMine] = React.useState<{ path: string; url: string }>();
  React.useEffect(() => () => void (mine && URL.revokeObjectURL(mine.url)), [mine]);
  const val = e.values.get(id) as Partial<FileData> | null | undefined;
  const url = (mine && val?.path === mine.path ? mine.url : e.fileUrl(val)) ?? undefined;
  const num = (name: string) => {
    const v = e.prop(id, name);
    return typeof v === "number" ? v : undefined;
  };
  const subtitles = e.prop(id, "subtitles");
  const player = {
    loop: e.prop(id, "loop") === true,
    autoplay: e.prop(id, "autoplay") === true,
    // 5 is Gradio's own default.
    skipPercent: (e.prop(id, "waveform_options") as { skip_length?: number } | undefined)?.skip_length || 5,
  };
  const download = e.prop(id, "show_download_button");

  if (!isAudioInput(e.config, id, e.prop(id, "interactive"), e.comp(id).props.value))
    return (
      <Field id={id}>
        {url ? (
          <AudioPlayer
            {...player}
            advanced
            url={url}
            downloadName={val?.orig_name}
            showDownload={download !== false}
            subtitles={Array.isArray(subtitles) ? subtitles : undefined}
            subtitlesUrl={e.fileUrl(subtitles) ?? undefined}
          />
        ) : (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">no audio yet</div>
        )}
      </Field>
    );

  return (
    <Field id={id}>
      <EnhancedAudioInput
        {...player}
        name={val?.orig_name}
        url={url}
        showDownload={download === true}
        sources={audioSources(e.prop(id, "sources"))}
        editable={e.prop(id, "editable") !== false}
        minLength={num("min_length")}
        maxLength={num("max_length")}
        // "numpy" (Gradio's default) means the function wants samples, which a WAV gives without a decoder.
        toWav={e.prop(id, "type") !== "filepath" || e.prop(id, "format") === "wav"}
        onFile={async (file, how) => {
          if (!file) {
            e.setValue(id, null);
            e.fire(id, "clear");
            return;
          }
          const sent = await e.upload(file);
          setMine({ path: sent.path, url: URL.createObjectURL(file) });
          e.setValue(id, sent);
          if (how === "upload") e.fire(id, "upload");
          if (how === "record") e.fire(id, "stop_recording");
        }}
      />
    </Field>
  );
}

/** An `image` or `video` component: the picture or clip for an output; a file picker with a preview for an input. */
function MediaField({ id, kind }: { id: number; kind: "image" | "video" }) {
  const e = useEngine();
  useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
  const [mine, setMine] = React.useState<{ path: string; url: string }>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  React.useEffect(() => () => void (mine && URL.revokeObjectURL(mine.url)), [mine]);
  // Gradio 5 holds a video as {video: FileData, subtitles}; an image as the FileData itself
  const held = e.values.get(id) as (Partial<FileData> & { video?: Partial<FileData> }) | null | undefined;
  const val = kind === "video" && held && "video" in held ? held.video : held;
  const url = (mine && val?.path === mine.path ? mine.url : e.fileUrl(val)) ?? undefined;
  // an upload has a path on the backend but no address to show it from: the browser's own copy is shown
  const input = isAudioInput(e.config, id, e.prop(id, "interactive"), e.comp(id).props.value);
  const shownMedia = url ? (
    kind === "image" ? (
      <img src={url} alt={String(e.prop(id, "label") ?? "image")} className="max-h-96 w-full rounded-md border object-contain" />
    ) : (
      <video controls src={url} className="max-h-96 w-full rounded-md border" />
    )
  ) : (
    <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">no {kind} yet</div>
  );
  return (
    <Field id={id}>
      {shownMedia}
      {input ? (
        <div className="flex flex-col gap-1.5">
          <Input
            id={`c${id}`}
            type="file"
            accept={`${kind}/*`}
            disabled={busy}
            onChange={async (ev) => {
              const picked = ev.target.files?.[0];
              ev.target.value = "";
              if (!picked) return;
              setBusy(true);
              setError("");
              try {
                const sent = await e.upload(picked);
                setMine({ path: sent.path, url: URL.createObjectURL(picked) });
                e.setValue(id, kind === "video" ? { video: sent, subtitles: null } : sent);
                e.fire(id, "upload");
              } catch (x) {
                setError(x instanceof Error ? x.message : String(x));
              } finally {
                setBusy(false);
              }
            }}
          />
          {val ? (
            <Button size="sm" variant="ghost" className="h-6 w-fit px-2" onClick={() => (e.setValue(id, null), e.fire(id, "clear"))}>
              Clear
            </Button>
          ) : null}
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
      ) : null}
    </Field>
  );
}

type Table = { headers: string[]; data: unknown[][] };
/** A `dataframe` value as a table: Gradio 5 sends {headers, data}; a bare list of rows is read too. */
export const tableOf = (v: unknown): Table => {
  if (Array.isArray(v)) return { headers: [], data: v.map((r) => (Array.isArray(r) ? r : [r])) };
  if (v && typeof v === "object" && Array.isArray((v as Table).data)) {
    const t = v as Partial<Table>;
    return { headers: Array.isArray(t.headers) ? t.headers.map(String) : [], data: t.data!.map((r) => (Array.isArray(r) ? r : [r])) };
  }
  return { headers: [], data: [] };
};

/** A `dataframe`: a table. Editable where the tab reads it as an input; a cell typed as a number stays a number. */
function DataframeField({ id }: { id: number }) {
  const e = useEngine();
  useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
  const t = tableOf(e.values.get(id));
  const editable = e.prop(id, "interactive") !== false && e.config.dependencies.some((d) => d.inputs.includes(id));
  const set = (r: number, c: number, text: string) => {
    const was = t.data[r][c];
    const data = t.data.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? (typeof was === "number" && text.trim() !== "" && !Number.isNaN(Number(text)) ? Number(text) : text) : cell)) : row));
    e.setValue(id, { headers: t.headers, data, metadata: null });
  };
  return (
    <Field id={id}>
      {t.data.length || t.headers.length ? (
        <div className="max-h-96 overflow-auto rounded-md border">
          <table className="w-full text-sm" data-testid="dataframe">
            {t.headers.length ? (
              <thead className="bg-muted/50 text-left">
                <tr>
                  {t.headers.map((h, i) => (
                    <th key={i} className="px-2 py-1 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {t.data.map((row, r) => (
                <tr key={r} className="border-t">
                  {row.map((cell, c) => (
                    <td key={c} className="px-2 py-1">
                      {editable ? (
                        <input className="w-full bg-transparent" value={String(cell ?? "")} onChange={(ev) => set(r, c, ev.target.value)} />
                      ) : (
                        String(cell ?? "")
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">no rows</div>
      )}
    </Field>
  );
}

/** A `dataset` (what `gr.Examples` makes): a table of samples; picking one fills the inputs, through the `load_example` event it carries. */
function DatasetField({ id }: { id: number }) {
  const e = useEngine();
  useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
  const [page, setPage] = React.useState(0);
  const samples = (Array.isArray(e.prop(id, "samples")) ? e.prop(id, "samples") : []) as unknown[][];
  const headers = (Array.isArray(e.prop(id, "headers")) ? e.prop(id, "headers") : []) as (string | null)[];
  const per = Math.max(1, Number(e.prop(id, "samples_per_page")) || 10);
  const pages = Math.max(1, Math.ceil(samples.length / per));
  const from = Math.min(page, pages - 1) * per;
  const text = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return (
    <div className="flex flex-col gap-1.5" data-testid="dataset">
      <Label>{String(e.prop(id, "label") ?? "Examples")}</Label>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          {headers.some(Boolean) ? (
            <thead className="bg-muted/50 text-left">
              <tr>
                {headers.map((h, i) => (
                  <th key={i} className="px-2 py-1 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {samples.slice(from, from + per).map((row, i) => (
              <tr
                key={from + i}
                tabIndex={0}
                className="cursor-pointer border-t hover:bg-muted/50"
                onClick={() => (e.setValue(id, from + i), e.fire(id, "click"))}
                onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), e.setValue(id, from + i), e.fire(id, "click"))}
              >
                {row.map((cell, j) => (
                  <td key={j} className="max-w-xs truncate px-2 py-1">
                    {text(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div className="flex items-center gap-2 text-xs">
          <Button size="sm" variant="ghost" className="h-6 px-2" disabled={from === 0} onClick={() => setPage(Math.max(0, from / per - 1))}>
            Previous
          </Button>
          <span>
            {from / per + 1} / {pages}
          </span>
          <Button size="sm" variant="ghost" className="h-6 px-2" disabled={from / per + 1 >= pages} onClick={() => setPage(from / per + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The value of a `label`: Gradio 5 sends {label, confidences: [{label, confidence}]}; a plain string is read as the label. */
export const labelOf = (v: unknown): { label: string; confidences: { label: string; confidence: number }[] } => {
  if (typeof v === "string") return { label: v, confidences: [] };
  const o = (v && typeof v === "object" ? v : {}) as { label?: unknown; confidences?: unknown };
  const conf = Array.isArray(o.confidences) ? o.confidences : [];
  return {
    label: o.label == null ? "" : String(o.label),
    confidences: conf
      .filter((c): c is { label: unknown; confidence: unknown } => !!c && typeof c === "object")
      .map((c) => ({ label: String(c.label), confidence: Math.max(0, Math.min(1, Number(c.confidence) || 0)) })),
  };
};

/**
 * What a `gr.HTML` shows: the engine's markup in an iframe with an opaque origin (`sandbox=""`: no scripts, no forms, no same-origin)
 * under a policy that loads nothing from outside (no network, only inline styles and data: images). It never enters this page.
 */
export const htmlFrameDocument = (html: string): string =>
  `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>:root{color-scheme:light dark}body{margin:0;font:14px system-ui,sans-serif}</style>${html}`;

/** A frame cannot size itself without scripts: a guess from the markup (about one line per block tag or line break), which the user can drag taller. */
export const htmlFrameHeight = (html: string): number => {
  const lines = (html.match(/<\/(h[1-6]|p|div|li|tr|pre)>|<br\s*\/?>/gi) ?? []).length || 1;
  return Math.min(480, Math.max(48, 24 * lines + 16));
};

export const unsupportedTypes = (config: { components: { type: string }[] }): string[] =>
  [...new Set(config.components.map((c) => c.type).filter((t) => !SUPPORTED_TYPES.has(t)))];

const Ctx = React.createContext<Engine>(null as any);
export const useEngine = () => React.useContext(Ctx);

export function Page({ engine }: { engine: Engine }) {
  useSyncExternalStore(engine.subscribe, engine.snapshot, engine.snapshot);
  return (
    <Ctx.Provider value={engine}>
      <div className="flex flex-col gap-3">
        <Kids nodes={engine.config.layout.children} />
      </div>
    </Ctx.Provider>
  );
}

function Field({ id, children, inline }: { id: number; children: React.ReactNode; inline?: boolean }) {
  const e = useEngine();
  const label = e.prop(id, "label");
  const info = e.prop(id, "info");
  const show = e.prop(id, "show_label") !== false && e.prop(id, "container") !== false;
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      {show && label && !inline ? <Label htmlFor={`c${id}`}>{label}</Label> : null}
      {children}
      {info ? <p className="text-xs text-muted-foreground">{info}</p> : null}
    </div>
  );
}

/**
 * The children of a container. A run of `tabitem` siblings is one tab bar: under a `tabs` node that is all of its children,
 * and a `gr.Tab` (Gradio calls it `tabitem`) that has no `gr.Tabs` around it (Gradio allows it) gets one made here.
 */
function Kids({ nodes, selected, inRow }: { nodes?: Node[]; selected?: unknown; inRow?: boolean }) {
  const e = useEngine();
  const out: React.ReactNode[] = [];
  let run: Node[] = [];
  const flush = () => {
    if (run.length) out.push(<TabGroup key={`tabs${run[0].id}`} nodes={run} selected={selected} />);
    run = [];
  };
  for (const n of nodes ?? []) {
    if (e.comp(n.id)?.type === "tabitem") run.push(n);
    else {
      flush();
      if (!shown(e, n)) continue; // nothing to draw, and no empty slot in a row
      out.push(inRow ? <RowItem key={n.id} node={n} /> : <Block key={n.id} node={n} />);
    }
  }
  flush();
  return <>{out}</>;
}

const CONTAINERS = new Set(["row", "column", "group", "form", "accordion", "tabs", "tabitem"]);

/** Is there anything to draw for this node? A container whose children are all hidden is hidden too, as in Gradio (a `form` of one hidden textbox is no column). */
function shown(e: Engine, n: Node): boolean {
  const c = e.comp(n.id);
  if (!c || e.prop(c.id, "visible") === false || c.type === "state") return false; // a gr.State holds a value and draws nothing
  return CONTAINERS.has(c.type) ? (n.children ?? []).some((k) => shown(e, k)) : true;
}

/**
 * One child of a row. Gradio shares a row's width by each child's `scale` (default 1) and wraps a child under the others when
 * its `min_width` (default 160px) no longer fits: a seed box with scale 9 next to a checkbox with scale 1, two columns of 320px.
 * An icon button keeps the width of its icon.
 */
function RowItem({ node }: { node: Node }) {
  const e = useEngine();
  const c = e.comp(node.id);
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  const style: React.CSSProperties =
    c?.type === "iconbutton"
      ? { flex: "none" }
      : { flex: `${num(e.prop(node.id, "scale"), 1)} 1 0%`, minWidth: `min(${num(e.prop(node.id, "min_width"), 160)}px, 100%)` };
  return (
    <div className="flex min-w-0 flex-col" style={style}>
      <Block node={node} />
    </div>
  );
}

/** Tab contents stay mounted (hidden when inactive): an audio player or a value is not reset by switching tabs. */
function TabGroup({ nodes, selected }: { nodes: Node[]; selected?: unknown }) {
  const e = useEngine();
  const tabs = nodes.filter((n) => e.prop(n.id, "visible") !== false);
  if (!tabs.length) return null;
  const first =
    tabs.find((n) => selected != null && String(e.prop(n.id, "id")) === String(selected)) ??
    (typeof selected === "number" ? tabs[selected] : undefined) ??
    tabs[0];
  return (
    <Tabs defaultValue={String(first.id)} className="w-full">
      <TabsList className="h-auto flex-wrap justify-start">
        {tabs.map((n) => (
          <TabsTrigger key={n.id} value={String(n.id)} disabled={e.prop(n.id, "interactive") === false}>
            {String(e.prop(n.id, "label") ?? "Tab")}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((n) => (
        <TabsContent key={n.id} value={String(n.id)} forceMount className="data-[state=inactive]:hidden">
          <div className="flex flex-col gap-3">
            <Kids nodes={n.children} />
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}

function Block({ node }: { node: Node }) {
  const e = useEngine();
  const c = e.comp(node.id);
  if (!c || !shown(e, node)) return null;
  const kids = <Kids nodes={node.children} />;
  const val = e.values.get(c.id);
  const interactive = e.prop(c.id, "interactive");

  switch (c.type) {
    case "row":
      return (
        <div className="flex flex-row flex-wrap items-start gap-3">
          <Kids nodes={node.children} inRow />
        </div>
      );
    case "column":
      return <div className="flex flex-col gap-3">{kids}</div>;
    case "group":
    case "form":
      return <div className={c.type === "group" ? "flex flex-col gap-3 rounded-md border p-3" : "flex flex-col gap-3"}>{kids}</div>;
    case "tabs":
      return <Kids nodes={node.children} selected={e.prop(c.id, "selected")} />;
    case "accordion":
      return (
        <Accordion type="single" collapsible defaultValue={e.prop(c.id, "open") === false ? undefined : "a"} className="rounded-md border px-3">
          <AccordionItem value="a" className="border-b-0">
            <AccordionTrigger>{e.prop(c.id, "label")}</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">{kids}</AccordionContent>
          </AccordionItem>
        </Accordion>
      );
    case "markdown":
      return <SimpleMarkdown text={String(val ?? "")} className="text-foreground" />;
    case "html":
      return (
        <iframe
          title={String(e.prop(c.id, "label") || "HTML")}
          sandbox=""
          srcDoc={htmlFrameDocument(String(val ?? ""))}
          className="w-full resize-y rounded-md border bg-background"
          style={{ height: htmlFrameHeight(String(val ?? "")) }}
        />
      );
    case "textbox": {
      const lines = Number(e.prop(c.id, "lines") ?? 1);
      const ro = interactive === false;
      return (
        <Field id={c.id}>
          {lines > 1 ? (
            <Textarea id={`c${c.id}`} rows={lines} readOnly={ro} value={val ?? ""} onChange={(ev) => e.setValue(c.id, ev.target.value)} />
          ) : (
            <Input id={`c${c.id}`} readOnly={ro} value={val ?? ""} onChange={(ev) => e.setValue(c.id, ev.target.value)} />
          )}
        </Field>
      );
    }
    case "number":
      return (
        <Field id={c.id}>
          <Input type="number" value={val ?? ""} onChange={(ev) => e.setValue(c.id, ev.target.value === "" ? null : Number(ev.target.value))} />
        </Field>
      );
    case "slider": {
      const min = e.prop(c.id, "minimum") ?? 0;
      const max = e.prop(c.id, "maximum") ?? 100;
      const step = e.prop(c.id, "step") ?? 1;
      return (
        <Field id={c.id}>
          <div className="flex items-center gap-3">
            <Slider min={min} max={max} step={step} value={[Number(val ?? min)]} onValueChange={([v]) => e.setValue(c.id, v)} />
            <span className="w-10 text-right text-sm tabular-nums">{val}</span>
          </div>
        </Field>
      );
    }
    case "checkbox":
      return (
        <div className="flex items-center gap-2">
          <Switch checked={!!val} onCheckedChange={(v) => e.setValue(c.id, v)} disabled={interactive === false} />
          <Label>{e.prop(c.id, "label")}</Label>
        </div>
      );
    case "dropdown":
    case "radio": {
      // values can be booleans/numbers (Hardware: true/false); Select needs strings
      const choices: [string, any][] = e.prop(c.id, "choices") ?? [];
      const idx = choices.findIndex(([, v]) => v === val);
      return (
        <Field id={c.id}>
          <Select value={idx >= 0 ? String(idx) : undefined} disabled={interactive === false} onValueChange={(i) => e.setValue(c.id, choices[Number(i)][1])}>
            <SelectTrigger>
              <SelectValue placeholder={String(val ?? "")} />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {choices.map(([label], i) => (
                <SelectItem key={i} value={String(i)}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      );
    }
    case "button": {
      const running = e.config.dependencies.some((d) => e.busy.has(d.id) && d.targets.some(([t]) => t === c.id));
      const variant = e.prop(c.id, "variant");
      return (
        <Button
          className="w-full"
          variant={variant === "stop" ? "destructive" : variant === "secondary" ? "secondary" : "default"}
          disabled={interactive === false || running}
          onClick={() => e.fire(c.id, "click")}
        >
          {running ? "Working… " : ""}
          {e.prop(c.id, "value")}
        </Button>
      );
    }
    case "iconbutton": {
      const name = String(e.prop(c.id, "value") ?? "");
      const known = ICON_BUTTONS[name];
      const running = e.config.dependencies.some((d) => e.busy.has(d.id) && d.targets.some(([t]) => t === c.id));
      return (
        <Button
          variant="outline"
          size={known ? "icon" : "sm"}
          title={known?.title ?? name}
          aria-label={known?.title ?? name}
          disabled={interactive === false || running}
          onClick={() => e.fire(c.id, "click")}
        >
          {known ? React.createElement(known.icon, { className: `h-4 w-4${running ? " animate-spin" : ""}`, "aria-hidden": true }) : name}
        </Button>
      );
    }
    case "file":
      return <FileField id={c.id} />;
    case "audio":
      return <AudioField id={c.id} />;
    case "gallery": {
      // Read-only: a gallery that takes uploads is drawn as the pictures it holds; each one opens at full size in a new tab.
      const items = galleryItems(val);
      const cols = e.prop(c.id, "columns");
      const n = Math.max(1, Math.min(6, Math.floor(Number(Array.isArray(cols) ? cols[0] : cols)) || 2));
      return (
        <Field id={c.id}>
          {items.length ? (
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} data-testid="gallery">
              {items.map((g, i) => {
                const url = e.fileUrl(g.file);
                if (!url) return null;
                return (
                  <figure key={`${g.file.path}-${i}`} className="m-0 flex flex-col gap-1">
                    {g.kind === "video" ? (
                      <video controls src={url} className="w-full rounded-md border" />
                    ) : (
                      <a href={url} target="_blank" rel="noreferrer noopener">
                        <img src={url} alt={g.caption || `item ${i + 1}`} loading="lazy" className="w-full rounded-md border object-cover" />
                      </a>
                    )}
                    {g.caption ? <figcaption className="text-xs text-muted-foreground">{g.caption}</figcaption> : null}
                  </figure>
                );
              })}
            </div>
          ) : (
            <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">no images yet</div>
          )}
        </Field>
      );
    }
    case "state":
      return null;
    case "image":
    case "video":
      return <MediaField id={c.id} kind={c.type} />;
    case "dataframe":
      return <DataframeField id={c.id} />;
    case "dataset":
      return <DatasetField id={c.id} />;
    case "checkboxgroup": {
      const choices: [string, any][] = e.prop(c.id, "choices") ?? [];
      const picked: unknown[] = Array.isArray(val) ? val : [];
      return (
        <Field id={c.id}>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {choices.map(([label, value], i) => (
              <label key={i} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  disabled={interactive === false}
                  checked={picked.includes(value)}
                  onChange={(ev) => e.setValue(c.id, ev.target.checked ? [...picked, value] : picked.filter((x) => x !== value))}
                />
                {label}
              </label>
            ))}
          </div>
        </Field>
      );
    }
    case "label": {
      const l = labelOf(val);
      return (
        <Field id={c.id}>
          {e.prop(c.id, "show_heading") !== false && l.label ? <div className="text-lg font-semibold">{l.label}</div> : null}
          {l.confidences.map((k, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <span className="w-32 truncate">{k.label}</span>
              <Progress value={k.confidence * 100} />
              <span className="w-12 text-right tabular-nums">{Math.round(k.confidence * 100)}%</span>
            </div>
          ))}
        </Field>
      );
    }
    case "code":
      return (
        <Field id={c.id}>
          <Textarea
            id={`c${c.id}`}
            className="font-mono text-xs"
            rows={Math.max(3, Math.min(30, Number(e.prop(c.id, "lines") ?? 5)))}
            readOnly={interactive === false}
            value={val ?? ""}
            onChange={(ev) => e.setValue(c.id, ev.target.value)}
          />
        </Field>
      );
    case "colorpicker":
      return (
        <Field id={c.id}>
          <input id={`c${c.id}`} type="color" disabled={interactive === false} value={typeof val === "string" && /^#[0-9a-f]{6}$/i.test(val) ? val : "#000000"} onChange={(ev) => e.setValue(c.id, ev.target.value)} />
        </Field>
      );
    case "downloadbutton": {
      const url = e.fileUrl(val);
      const name = (val as Partial<FileData> | null | undefined)?.orig_name;
      const label = String(e.prop(c.id, "label") ?? e.prop(c.id, "value") ?? "Download");
      return url ? (
        <Button asChild className="w-full" variant={e.prop(c.id, "variant") === "primary" ? "default" : "secondary"}>
          <a href={url} download={name} onClick={() => e.fire(c.id, "click")}>
            {label}
          </a>
        </Button>
      ) : (
        <Button className="w-full" variant="secondary" disabled>
          {label}
        </Button>
      );
    }
    case "json":
      return val == null ? null : <pre className="text-xs overflow-auto max-h-40">{JSON.stringify(val, null, 1)}</pre>;
    default:
      return <div className="rounded-sm border border-amber-500 p-2 text-xs">unsupported component: {c.type}</div>;
  }
}

/** What is running, the last errors and the notices. Draws nothing while there is none of those, so a caller can float it over the page. */
export function StatusBar({ engine, className }: { engine: Engine; className?: string }) {
  useSyncExternalStore(engine.subscribe, engine.snapshot, engine.snapshot);
  const running = [...engine.busy].map((id) => engine.config.dependencies[id]);
  useElapsed(running.length > 0); // draws again every second while something runs
  if (!running.length && !engine.errors.length && !engine.toasts.length) return null;
  return (
    <div className={`flex flex-col gap-1 text-xs${className ? ` ${className}` : ""}`}>
      {running.map((d) => {
        const p = engine.progress.get(d.id);
        const seconds = (Date.now() - (engine.started.get(d.id) ?? Date.now())) / 1000;
        return (
          <div key={d.id} className="flex flex-col gap-1">
            <span>
              running <code>{d.api_name}</code> <span className="tabular-nums">{elapsedText(seconds)}</span> {p?.desc ? `— ${p.desc}` : ""}
            </span>
            <Progress value={(p?.fraction ?? 0) * 100} />
          </div>
        );
      })}
      <DownloadNotice busy={running.length > 0} />
      {engine.errors.slice(-2).map((m, i) => (
        <div key={i} className="text-destructive">
          {m}
        </div>
      ))}
      {engine.toasts.map((t) => (
        <button key={t.id} className="text-left rounded-sm bg-secondary px-2 py-1" onClick={() => engine.dismissToast(t.id)}>
          {t.level}: {t.message}
        </button>
      ))}
    </div>
  );
}

export function WireLog({ engine }: { engine: Engine }) {
  useSyncExternalStore(engine.subscribe, engine.snapshot);
  return (
    <pre className="max-h-64 overflow-auto rounded-sm bg-secondary p-2 text-[11px] leading-snug whitespace-pre-wrap break-all">
      {engine.wire.map((w) => `${w.kind} ${w.api} ${w.text}`).join("\n") || "(nothing sent yet)"}
    </pre>
  );
}

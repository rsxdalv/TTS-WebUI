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
import type { Engine, Node } from "./engine";

/** Component types the renderer draws. A tab with any other type cannot use the Mirror and Lite stages. */
export const SUPPORTED_TYPES = new Set([
  "row", "column", "group", "form", "accordion", "tabs", "tabitem", "markdown", "textbox", "number",
  "slider", "checkbox", "dropdown", "radio", "button", "audio", "json",
]);
export const unsupportedTypes = (config: { components: { type: string }[] }): string[] =>
  [...new Set(config.components.map((c) => c.type).filter((t) => !SUPPORTED_TYPES.has(t)))];

const Ctx = React.createContext<Engine>(null as any);
export const useEngine = () => React.useContext(Ctx);

export function Page({ engine }: { engine: Engine }) {
  useSyncExternalStore(engine.subscribe, engine.snapshot);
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
function Kids({ nodes, selected }: { nodes?: Node[]; selected?: unknown }) {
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
      out.push(<Block key={n.id} node={n} />);
    }
  }
  flush();
  return <>{out}</>;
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
  if (!c) return null;
  if (e.prop(c.id, "visible") === false) return null;
  const kids = <Kids nodes={node.children} />;
  const val = e.values.get(c.id);
  const interactive = e.prop(c.id, "interactive");

  switch (c.type) {
    case "row":
      return <div className="flex flex-row flex-wrap gap-3 items-start *:flex-1 *:min-w-32">{kids}</div>;
    case "column":
      return <div className="flex flex-col gap-3 flex-1 min-w-[16rem]">{kids}</div>;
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
    case "audio": {
      const url = e.fileUrl(val);
      return (
        <Field id={c.id}>
          {url ? <audio controls autoPlay src={url} className="w-full" /> : <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">no audio yet</div>}
        </Field>
      );
    }
    case "json":
      return val == null ? null : <pre className="text-xs overflow-auto max-h-40">{JSON.stringify(val, null, 1)}</pre>;
    default:
      return <div className="rounded-sm border border-amber-500 p-2 text-xs">unsupported component: {c.type}</div>;
  }
}

export function StatusBar({ engine }: { engine: Engine }) {
  useSyncExternalStore(engine.subscribe, engine.snapshot);
  const running = [...engine.busy].map((id) => engine.config.dependencies[id]);
  return (
    <div className="flex flex-col gap-1 text-xs">
      {running.map((d) => {
        const p = engine.progress.get(d.id);
        return (
          <div key={d.id} className="flex flex-col gap-1">
            <span>
              running <code>{d.api_name}</code> {p?.desc ? `— ${p.desc}` : ""}
            </span>
            <Progress value={(p?.fraction ?? 0) * 100} />
          </div>
        );
      })}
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

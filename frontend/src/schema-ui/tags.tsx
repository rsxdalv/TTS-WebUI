import React from "react";
import {
  BrainCogIcon,
  CableIcon,
  CpuIcon,
  FolderOpenIcon,
  MemoryStickIcon,
  MicrochipIcon,
  PackageCheckIcon,
  RefreshCwIcon,
  ServerOffIcon,
  TicketSlashIcon,
  TicketXIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Label } from "../components/ui/label";
import { Switch } from "../components/ui/switch";
import { ParameterSlider } from "../components/GenericSlider";
import { PromptTextArea } from "../components/PromptTextArea";
import { SeedInput } from "../components/SeedInput";
import { AudioInput, AudioOutput } from "../components/AudioComponents";
import { GenerationHistorySimple } from "../components/GenerationHistory";
import { HyperParameters } from "../components/HyperParameters";
import { RadioWithLabel } from "../components/component/RadioWithLabel";
import { SelectWithLabel } from "../components/component/SelectWithLabel";
import { toLocalCacheFile } from "../types/LocalCacheFile";
import { cn } from "../lib/utils";
import { evaluate } from "./expr";
import { Nodes, resolveProps, useScope } from "./Renderer";
import { registerTag, type TagProps } from "./registry";
import { eventValue, getPath, RuntimeContext, useEnginePageRuntime, useRuntime, type Runtime } from "./runtime";
import type { EnginePageProps } from "./types";

// ---------------------------------------------------------------- helpers

/** The icons a page may name (`icon="cpu"`). A name that is not here shows nothing. */
const ICONS: Record<string, LucideIcon> = {
  cable: CableIcon,
  cpu: CpuIcon,
  microchip: MicrochipIcon,
  "memory-stick": MemoryStickIcon,
  "brain-cog": BrainCogIcon,
  "ticket-x": TicketXIcon,
  "ticket-slash": TicketSlashIcon,
  "server-off": ServerOffIcon,
  "package-check": PackageCheckIcon,
  "refresh-cw": RefreshCwIcon,
  "folder-open": FolderOpenIcon,
  trash: Trash2Icon,
};

const IconByName = ({ name, className }: { name?: unknown; className?: string }) => {
  const I = typeof name === "string" && Object.prototype.hasOwnProperty.call(ICONS, name) ? ICONS[name] : undefined;
  return I ? <I className={cn("h-5 w-5", className)} /> : null;
};

type Opt = { label: string; value: string; icon?: string; disabled?: boolean };

/** Options as a page may give them: strings, {label,value,icon,disabled}, or a {value: label} map. */
export function normalizeOptions(raw: unknown): Opt[] {
  if (Array.isArray(raw)) {
    return raw.flatMap((o): Opt[] => {
      if (typeof o === "string" || typeof o === "number") return [{ label: String(o), value: String(o) }];
      if (o && typeof o === "object" && "value" in o) {
        const r = o as Record<string, unknown>;
        return [{ value: String(r.value), label: String(r.label ?? r.value), icon: typeof r.icon === "string" ? r.icon : undefined, disabled: r.disabled === true }];
      }
      return [];
    });
  }
  if (raw && typeof raw === "object") return Object.entries(raw as Record<string, unknown>).map(([value, label]) => ({ value, label: String(label) }));
  return [];
}

/** Options that are the node's own <Option> children (so a <For> can make them), after the `options` prop. */
function useOptions(p: TagProps): Opt[] {
  const scope = useScope(p.vars);
  const fromChildren: Opt[] = [];
  const walk = (nodes: TagProps["node"]["children"], vars?: Record<string, unknown>) => {
    for (const n of nodes ?? []) {
      if (typeof n === "string") continue;
      const sc = { ...scope, vars: { ...scope.vars, ...vars } };
      if (n.type === "Option") {
        const pr = resolveProps(n.props, sc);
        fromChildren.push({ value: String(pr.value ?? ""), label: String(pr.label ?? pr.value ?? ""), icon: pr.icon, disabled: pr.disabled === true });
      } else if (n.type === "For") {
        const each = evaluate(String(n.props?.each ?? ""), sc);
        const as = typeof n.props?.as === "string" ? n.props.as : "item";
        if (Array.isArray(each)) each.forEach((item, i) => walk(n.children, { ...vars, [as]: item, $index: i }));
      }
    }
  };
  walk(p.node.children);
  return [...normalizeOptions(p.props.options), ...fromChildren];
}

const bindOf = (p: TagProps): string => (typeof p.props.bind === "string" ? p.props.bind : "");

function useBound(p: TagProps) {
  const rt = useRuntime();
  const bind = bindOf(p);
  const value = rt && bind ? getPath(rt.state, bind) : undefined;
  const set = (v: unknown) => rt && bind && rt.setPath(bind, v);
  return { rt, bind, value, set };
}

const needsPage = (name: string) => (
  <div className="rounded border border-dashed p-2 text-xs text-muted-foreground">&lt;{name}&gt; needs an EnginePage around it.</div>
);

// ---------------------------------------------------------------- page root

function EnginePageTag({ props, node, vars }: TagProps) {
  // The page's own props are plain data: its defaults and endpoints are not templates.
  const page = props as unknown as EnginePageProps;
  const rt = useEnginePageRuntime(page);
  return (
    <RuntimeContext.Provider value={rt}>
      <div className="flex w-full flex-col gap-4 p-4" data-testid="engine-page">
        <Nodes nodes={node.children} vars={vars} />
      </div>
    </RuntimeContext.Provider>
  );
}
registerTag("EnginePage", EnginePageTag, { raw: true });

// ---------------------------------------------------------------- control flow

/** Splits children at the first <Else>: what comes before is shown when the condition holds, what comes after when it does not. */
const splitElse = (children: TagProps["node"]["children"]) => {
  const i = (children ?? []).findIndex((c) => typeof c !== "string" && c.type === "Else");
  return i < 0 ? { then: children ?? [], otherwise: [] } : { then: (children ?? []).slice(0, i), otherwise: (children ?? []).slice(i + 1) };
};

registerTag("Show", ({ props, node, vars }) => {
  const { then, otherwise } = splitElse(node.children);
  return <Nodes nodes={props.when ? then : otherwise} vars={vars} />;
});

registerTag("For", ({ props, node, vars }) => {
  const items = Array.isArray(props.each) ? props.each : [];
  const as = typeof props.as === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(props.as) ? props.as : "item";
  const limit = 1000;
  return (
    <>
      {items.slice(0, limit).map((item, i) => (
        <Nodes key={i} nodes={node.children} vars={{ ...vars, [as]: item, $index: i }} />
      ))}
    </>
  );
});

registerTag("Match", ({ props, node, vars }) => {
  const scope = useScope(vars);
  const kids = (node.children ?? []).filter((c): c is Exclude<typeof c, string> => typeof c !== "string");
  const hit = kids.find((c) => c.type === "Case" && resolveProps(c.props, scope).is === props.on) ?? kids.find((c) => c.type === "Default");
  return hit ? <Nodes nodes={hit.children} vars={vars} /> : null;
});
// <Case> and <Default> are read by their <Match>; on their own they draw nothing.
registerTag("Case", () => null);
registerTag("Default", () => null);
registerTag("Else", () => null);
registerTag("Option", () => null);

registerTag("Fragment", ({ node, vars }) => <Nodes nodes={node.children} vars={vars} />);

/** <Data id="voices" ext="voices" deps={["model"]} />: loads `ext.<name>` into `$data.<id>` when the page opens and when a dependency changes. */
registerTag(
  "Data",
  ({ props, vars }) => {
    const rt = useRuntime();
    const scope = useScope(vars);
    const id = typeof props.id === "string" ? props.id : "";
    const ext = typeof props.ext === "string" ? props.ext : id;
    const deps = (Array.isArray(props.deps) ? props.deps : []).map((d) => JSON.stringify(evaluate(String(d), scope) ?? null)).join("|");
    const load = React.useRef<() => void>(() => {});
    load.current = () => {
      if (rt && id) rt.callExt(ext, scope, { into: `data:${id}` }).catch(() => {});
    };
    const ready = !!rt;
    React.useEffect(() => {
      if (ready) load.current();
    }, [ready, id, ext, deps]);
    return null;
  },
  { raw: true }
);

// ---------------------------------------------------------------- layout and text

registerTag("Card", ({ props, node, vars }) => (
  <Card className={typeof props.className === "string" ? props.className : undefined}>
    {(props.title || props.description) && (
      <CardHeader className="pb-2">
        {props.title ? <CardTitle>{String(props.title)}</CardTitle> : null}
        {props.description ? <CardDescription>{String(props.description)}</CardDescription> : null}
      </CardHeader>
    )}
    <CardContent className={cn("space-y-4", typeof props.contentClassName === "string" && props.contentClassName)}>
      <Nodes nodes={node.children} vars={vars} />
    </CardContent>
  </Card>
));

registerTag("Icon", ({ props }) => <IconByName name={props.name} className={typeof props.className === "string" ? props.className : undefined} />);

registerTag("Label", ({ props, node, vars }) => (
  <Label className={typeof props.className === "string" ? props.className : undefined}>
    <Nodes nodes={node.children} vars={vars} />
  </Label>
));

// ---------------------------------------------------------------- inputs

const labelOf = (v: unknown) => (typeof v === "string" ? v : "");

registerTag("Slider", (p) => {
  const { rt, bind, value, set } = useBound(p);
  if (!rt) return needsPage("Slider");
  const { props } = p;
  const min = Number(props.min ?? 0);
  const num = typeof value === "number" ? value : Number(value ?? min);
  return (
    <ParameterSlider
      params={{ [bind]: Number.isFinite(num) ? num : min }}
      name={bind}
      onChange={(e) => set(Number(e.target.value))}
      label={labelOf(props.label)}
      min={min}
      max={Number(props.max ?? 100)}
      step={Number(props.step ?? 1)}
      decimals={Number(props.decimals ?? 0)}
      orientation={props.orientation === "vertical" ? "vertical" : "horizontal"}
      className={typeof props.className === "string" ? props.className : undefined}
      disabled={props.disabled === true}
    />
  );
});

registerTag("TextArea", (p) => {
  const { rt, bind, value, set } = useBound(p);
  if (!rt) return needsPage("TextArea");
  const { props } = p;
  return (
    <PromptTextArea
      params={{ [bind]: typeof value === "string" ? value : "" }}
      handleChange={(e) => set(eventValue(e))}
      label={labelOf(props.label)}
      name={bind}
      rows={props.rows === undefined ? undefined : Number(props.rows)}
      placeholder={typeof props.placeholder === "string" ? props.placeholder : undefined}
      className={typeof props.className === "string" ? props.className : undefined}
    />
  );
});

registerTag("Radio", (p) => {
  const { rt, bind, value, set } = useBound(p);
  const options = useOptions(p);
  if (!rt) return needsPage("Radio");
  const { props } = p;
  return (
    <RadioWithLabel
      label={labelOf(props.label)}
      name={bind}
      inline={props.inline === true}
      variant={props.variant === "horizontal" ? "horizontal" : "vertical"}
      className={typeof props.className === "string" ? props.className : undefined}
      value={value === undefined || value === null ? undefined : String(value)}
      onChange={(e) => set(e.target.value)}
      options={options.map((o) => ({
        value: o.value,
        disabled: o.disabled,
        label: o.icon ? (
          <div className="flex items-center gap-2">
            <IconByName name={o.icon} />
            <span>{o.label}</span>
          </div>
        ) : (
          o.label
        ),
      }))}
    />
  );
});

registerTag("Select", (p) => {
  const { rt, bind, value, set } = useBound(p);
  const options = useOptions(p);
  if (!rt) return needsPage("Select");
  return (
    <SelectWithLabel
      name={bind}
      label={labelOf(p.props.label)}
      value={value === undefined || value === null ? undefined : String(value)}
      onChange={(e) => set(e.target.value)}
      options={options.map(({ label, value }) => ({ label, value }))}
    />
  );
});

registerTag("Toggle", (p) => {
  const { rt, bind, value, set } = useBound(p);
  if (!rt) return needsPage("Toggle");
  const id = `toggle-${bind}`;
  return (
    <div className="flex items-center space-x-2">
      <Switch id={id} checked={value === true} onCheckedChange={(on) => set(on)} disabled={p.props.disabled === true} />
      <Label htmlFor={id}>{labelOf(p.props.label)}</Label>
      <IconByName name={p.props.icon} />
    </div>
  );
});

/** The seed and its "randomize" switch: they use the page's `seed` and `use_random_seed` keys. */
registerTag("Seed", () => {
  const rt = useRuntime();
  if (!rt) return needsPage("Seed");
  return (
    <div className="cell">
      <SeedInput params={rt.state as any} handleChange={(e) => rt.setPath(e.target.name, eventValue(e as any))} />
    </div>
  );
});

registerTag("AudioInput", (p) => {
  const { rt, value, set } = useBound(p);
  if (!rt) return needsPage("AudioInput");
  const label = labelOf(p.props.label) || "Input file:";
  return (
    <div className="pt-2">
      <Label className="mb-1 flex items-center gap-2">{label.endsWith(":") ? label : `${label}:`}</Label>
      <AudioInput url={(value as { path?: string } | undefined)?.path} label={label} callback={(file) => set(toLocalCacheFile(file))} filter={rt.page.selfSendTo} />
    </div>
  );
});

registerTag("Button", (p) => {
  const rt = useRuntime();
  const scope = useScope(p.vars);
  if (!rt) return needsPage("Button");
  const { props, node } = p;
  // The action is taken raw: its templates are filled in when it runs, against the state at that moment.
  const action = node.props?.onClick as any;
  const text = labelOf(props.label);
  return (
    <Button
      variant={props.variant === "outline" || props.variant === "ghost" || props.variant === "secondary" ? props.variant : "default"}
      size={props.size === "sm" || props.size === "icon" ? props.size : "default"}
      title={typeof props.title === "string" ? props.title : undefined}
      disabled={props.disabled === true}
      className={typeof props.className === "string" ? props.className : undefined}
      onClick={() => void rt.runAction(action, scope)}
    >
      <IconByName name={props.icon} />
      {text}
      {text === "" && !props.icon ? <Nodes nodes={node.children} vars={p.vars} /> : null}
    </Button>
  );
});

// ---------------------------------------------------------------- page chrome

registerTag("AudioOutput", ({ props }) => {
  const rt = useRuntime();
  if (!rt) return needsPage("AudioOutput");
  const last = rt.history[0];
  return (
    <AudioOutput audioOutput={last?.audio} label={labelOf(props.label) || "Output"} funcs={rt.funcs} metadata={last} filter={rt.page.selfSendTo} className={typeof props.className === "string" ? props.className : undefined} />
  );
});

registerTag("History", ({ props }) => {
  const rt = useRuntime();
  if (!rt) return needsPage("History");
  return (
    <GenerationHistorySimple
      name={labelOf(props.name) || rt.page.title || rt.page.id}
      historyData={rt.history}
      setHistoryData={rt.setHistory}
      funcs={rt.funcs}
      filter={rt.page.selfSendTo}
      getLabel={typeof props.labelKey === "string" ? (item: any) => String(item?.metadata?.[props.labelKey as string] ?? "").slice(0, 40) : undefined}
    />
  );
});

/** The host's generation controls (iterations, the Generate and Stop buttons): they call the page's `ext.generate`. */
registerTag("HyperParameters", (p) => {
  const rt = useRuntime();
  const scope = useScope(p.vars);
  if (!rt) return needsPage("HyperParameters");
  const ext = typeof p.props.ext === "string" ? p.props.ext : "generate";
  return (
    <HyperParameters
      genParams={rt.state as any}
      prefix={rt.page.history ?? rt.page.id}
      className={typeof p.props.className === "string" ? p.props.className : undefined}
      consumer={(params) => rt.callExt(ext, scope, { state: params, into: "history" })}
    />
  );
});

export type { Runtime };

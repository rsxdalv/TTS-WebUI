import React from "react";
import ReactMarkdown from "react-markdown";
import {
  ActivityIcon,
  AudioLinesIcon,
  AudioWaveformIcon,
  BrainCogIcon,
  CableIcon,
  CpuIcon,
  FolderOpenIcon,
  MemoryStickIcon,
  MicrochipIcon,
  MinusIcon,
  PackageCheckIcon,
  RefreshCwIcon,
  ServerOffIcon,
  TicketSlashIcon,
  TicketXIcon,
  Trash2Icon,
  WrapTextIcon,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Switch } from "../components/ui/switch";
import { ParameterSlider } from "../components/GenericSlider";
import { PromptTextArea } from "../components/PromptTextArea";
import { SeedInput } from "../components/SeedInput";
import { SingleFileUpload } from "../components/SingleFileUpload";
import { AudioInput, AudioOutput } from "../components/AudioComponents";
import { GenerationHistorySimple } from "../components/GenerationHistory";
import { HyperParameters } from "../components/HyperParameters";
import { RadioWithLabel } from "../components/component/RadioWithLabel";
import { SelectWithLabel } from "../components/component/SelectWithLabel";
import { toLocalCacheFile } from "../types/LocalCacheFile";
import { cn } from "../lib/utils";
import { VOCABULARY, isSafeUrl, type EvalContext, type PageNode } from "./contract";
import { ev, tpl } from "./eval";
import { eventValue, getPath, useRuntime, type Runtime } from "./runtime";

type Locals = Record<string, unknown> | undefined;
type Child = PageNode | string;
type TagProps = { node: PageNode; p: Record<string, any>; locals: Locals };

/** What an expression sees at this point of the page: the state, the data and the loop variables. */
function useCtx(locals: Locals): EvalContext {
  const rt = useRuntime();
  return React.useMemo(() => ({ state: rt?.state ?? {}, data: rt?.data ?? {}, logic: rt?.logic, locals }), [rt?.state, rt?.data, rt?.logic, locals]);
}

/**
 * The props of a node with what the vocabulary says is computed filled in: `expr` props are evaluated, `template`
 * props get their `{{ }}` holes filled, `options` may be a list or an expression. Everything else is as written
 * (actions stay raw: they run later, against the state of that moment).
 */
function resolveProps(node: PageNode, ctx: EvalContext): Record<string, any> {
  const spec = VOCABULARY[node.type]?.props ?? {};
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(node.props ?? {})) {
    const kind = spec[k]?.kind;
    out[k] = typeof v === "string" && (kind === "expr" || kind === "options") ? ev(v, ctx) : typeof v === "string" && kind === "template" ? tpl(v, ctx) : v;
  }
  return out;
}

/** One failed component must not take the page down with it. */
class Safe extends React.Component<{ name: string; children: React.ReactNode }, { error?: string }> {
  state: { error?: string } = {};
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="rounded border border-destructive p-2 text-xs text-destructive">
          &lt;{this.props.name}&gt; failed: {this.state.error}
        </div>
      );
    }
    return this.props.children;
  }
}

export function Nodes({ nodes, locals }: { nodes?: Child[]; locals?: Locals }) {
  return (
    <>
      {(nodes ?? []).map((n, i) => (
        <NodeView key={i} node={n} locals={locals} />
      ))}
    </>
  );
}

/** Draws one node of a page: a text, an html tag, or a tag of the vocabulary. */
export function NodeView({ node, locals }: { node: Child; locals?: Locals }) {
  const ctx = useCtx(locals);
  if (typeof node === "string") return <>{tpl(node, ctx)}</>;
  if (!node || typeof node.type !== "string") return null;

  const spec = VOCABULARY[node.type];
  if (!spec) {
    return (
      <div className="rounded border border-dashed p-2 text-xs text-muted-foreground" data-testid="unknown-tag">
        Unknown component &lt;{node.type}&gt;
      </div>
    );
  }
  const p = resolveProps(node, ctx);
  if (spec.group === "html") {
    const props: { className?: string } = typeof p.className === "string" ? { className: p.className } : {};
    return node.type === "hr" || node.type === "br" ? React.createElement(node.type, props) : React.createElement(node.type, props, <Nodes nodes={node.children} locals={locals} />);
  }
  const Tag = TAGS[node.type];
  if (!Tag) return null; // Data is hoisted out of the tree by the compiler; EnginePage is the page itself
  return (
    <Safe name={node.type}>
      <Tag node={node} p={p} locals={locals} />
    </Safe>
  );
}

// ---------------------------------------------------------------- helpers

const cls = (v: unknown) => (typeof v === "string" ? v : undefined);

/** The icon names a page may use (lucide, kebab-case). A name that is not here draws nothing. */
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
  minus: MinusIcon,
  activity: ActivityIcon,
  "audio-waveform": AudioWaveformIcon,
  "audio-lines": AudioLinesIcon,
  "wrap-text": WrapTextIcon,
  "folder-open": FolderOpenIcon,
  trash: Trash2Icon,
};
export const ICON_NAMES = Object.keys(ICONS);

const IconByName = ({ name, className }: { name?: unknown; className?: string }) => {
  const I = typeof name === "string" && Object.prototype.hasOwnProperty.call(ICONS, name) ? ICONS[name] : undefined;
  return I ? <I className={cn("h-5 w-5", className)} /> : null;
};

type Opt = { label: string; value: string; icon?: string };
/** Options as a page gives them: strings, numbers or { value, label?, icon? }. */
export function normalizeOptions(raw: unknown): Opt[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((o): Opt[] => {
    if (typeof o === "string" || typeof o === "number") return [{ label: String(o), value: String(o) }];
    if (o && typeof o === "object" && "value" in o) {
      const r = o as { value: unknown; label?: unknown; icon?: unknown };
      return [{ value: String(r.value), label: String(r.label ?? r.value), ...(typeof r.icon === "string" ? { icon: r.icon } : {}) }];
    }
    return [];
  });
}

function useBound({ node, p, locals }: TagProps) {
  const rt = useRuntime() as Runtime;
  const bind = String(node.props?.bind ?? "");
  const value = getPath(rt.state, bind);
  const set = (v: unknown) => {
    rt.setPath(bind, v);
    if (node.props?.onChange) void rt.runAction(node.props.onChange, locals);
  };
  return { rt, bind, value, set, label: typeof p.label === "string" ? p.label : "", disabled: p.disabled === true };
}

const Field = ({ p, children }: { p: Record<string, any>; children: React.ReactNode }) => (
  <div className={cn("flex flex-col gap-1", cls(p.className))}>
    {children}
    {typeof p.info === "string" && p.info ? <p className="text-xs text-muted-foreground">{p.info}</p> : null}
  </div>
);

const decimalsOf = (step: unknown, decimals?: unknown) =>
  typeof decimals === "number" && Number.isInteger(decimals) && decimals >= 0 ? decimals : (String(step ?? 1).split(".")[1] ?? "").length;

// ------------------------------------------------------------------- tags

const Show = ({ node, p, locals }: TagProps) => (p.when ? <Nodes nodes={node.children} locals={locals} /> : null);

const For = ({ node, p, locals }: TagProps) => {
  const items = Array.isArray(p.each) ? p.each.slice(0, 1000) : [];
  const as = String(node.props?.as);
  const index = typeof node.props?.index === "string" ? node.props.index : undefined;
  return (
    <>
      {items.map((item: unknown, i: number) => (
        <Nodes key={i} nodes={node.children} locals={{ ...locals, [as]: item, ...(index ? { [index]: i } : {}) }} />
      ))}
    </>
  );
};

const Match = ({ node, p, locals }: TagProps) => {
  const ctx = useCtx(locals);
  const kids = (node.children ?? []).filter((c): c is PageNode => typeof c !== "string");
  const hit = kids.find((c) => c.type === "Case" && typeof c.props?.is === "string" && ev(c.props.is, ctx) === p.value) ?? kids.find((c) => c.type === "Default");
  return hit ? <Nodes nodes={hit.children} locals={locals} /> : null;
};
// <Case> and <Default> are read by their <Match>; on their own they draw nothing.
const Nothing = () => null;

const SliderTag = (t: TagProps) => {
  const { bind, value, set, label, disabled } = useBound(t);
  const { node } = t;
  const min = Number(node.props?.min ?? 0);
  const num = typeof value === "number" ? value : Number(value ?? min);
  return (
    <Field p={t.p}>
      <ParameterSlider
        params={{ [bind]: Number.isFinite(num) ? num : min }}
        name={bind}
        onChange={(e) => set(Number(e.target.value))}
        label={label}
        min={min}
        max={Number(node.props?.max ?? 100)}
        step={Number(node.props?.step ?? 1)}
        decimals={decimalsOf(node.props?.step, node.props?.decimals)}
        orientation={node.props?.orientation === "vertical" ? "vertical" : "horizontal"}
        className={node.props?.orientation === "vertical" ? "h-40" : undefined}
        disabled={disabled}
      />
    </Field>
  );
};

const NumberInputTag = (t: TagProps) => {
  const { bind, value, set, label, disabled } = useBound(t);
  const { node } = t;
  return (
    <Field p={t.p}>
      {label ? <Label htmlFor={bind}>{label}</Label> : null}
      <Input
        id={bind}
        name={bind}
        type="number"
        min={node.props?.min as number | undefined}
        max={node.props?.max as number | undefined}
        step={node.props?.step as number | undefined}
        disabled={disabled}
        value={typeof value === "number" || typeof value === "string" ? value : ""}
        onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}
      />
    </Field>
  );
};

const TextInputTag = (t: TagProps) => {
  const { bind, value, set, label, disabled } = useBound(t);
  return (
    <Field p={t.p}>
      {label ? <Label htmlFor={bind}>{label}</Label> : null}
      <Input id={bind} name={bind} disabled={disabled} placeholder={typeof t.p.placeholder === "string" ? t.p.placeholder : undefined} value={typeof value === "string" ? value : value === null || value === undefined ? "" : String(value)} onChange={(e) => set(e.target.value)} />
    </Field>
  );
};

const TextAreaTag = (t: TagProps) => {
  const { bind, value, set, label } = useBound(t);
  return (
    <Field p={t.p}>
      <PromptTextArea
        params={{ [bind]: typeof value === "string" ? value : "" }}
        handleChange={(e) => set(eventValue(e))}
        label={label}
        name={bind}
        rows={t.node.props?.rows === undefined ? undefined : Number(t.node.props.rows)}
        placeholder={typeof t.p.placeholder === "string" ? t.p.placeholder : undefined}
      />
    </Field>
  );
};

const RadioTag = (t: TagProps) => {
  const { bind, value, set, label, disabled } = useBound(t);
  const options = normalizeOptions(t.p.options);
  return (
    <Field p={t.p}>
      <RadioWithLabel
        label={label}
        name={bind}
        inline={options.length <= 4}
        variant="horizontal"
        value={value === null || value === undefined ? undefined : String(value)}
        onChange={(e) => set(e.target.value)}
        disabled={disabled}
        options={options.map((o) => ({
          value: o.value,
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
    </Field>
  );
};

// A dropdown cannot show an item whose value is "" (it is how it shows "nothing chosen"), and an engine's list may carry one ("No prompt"):
// the item is left out, and clearing is the page's own button.
export const selectOptions = (raw: unknown): Opt[] => normalizeOptions(raw).filter((o) => o.value !== "");

const SelectTag = (t: TagProps) => {
  const { bind, value, set, label } = useBound(t);
  return (
    <Field p={t.p}>
      <SelectWithLabel name={bind} label={label} value={value === null || value === undefined ? undefined : String(value)} onChange={(e) => set(e.target.value)} options={selectOptions(t.p.options)} />
    </Field>
  );
};

const ToggleTag = (t: TagProps) => {
  const { bind, value, set, label, disabled } = useBound(t);
  const id = `toggle-${bind}`;
  return (
    <Field p={t.p}>
      <div className="flex items-center space-x-2">
        <Switch id={id} checked={value === true} onCheckedChange={(on) => set(on)} disabled={disabled} />
        <Label htmlFor={id}>{label}</Label>
        <IconByName name={t.node.props?.icon} />
      </div>
    </Field>
  );
};

/** The seed and its "randomize" switch. `randomBind` names the switch's state field (default `use_random_seed`). */
const SeedInputTag = (t: TagProps) => {
  const { rt, bind } = useBound(t);
  const random = typeof t.node.props?.randomBind === "string" ? t.node.props.randomBind : "use_random_seed";
  return (
    <Field p={t.p}>
      <div className="cell">
        <SeedInput
          params={{ seed: getPath(rt.state, bind) as number, use_random_seed: getPath(rt.state, random) === true }}
          handleChange={(e) => {
            const v = eventValue(e as any);
            rt.setPath(e.target.name === "use_random_seed" ? random : bind, v);
          }}
        />
      </div>
    </Field>
  );
};

/** A file the user picks. The host's file input plays audio, so that is what it takes; `accept` is not used. */
/** A page's `accept` (".json, .txt") as the drop zone's accept map; a type this table does not know is any file. */
const MIME_OF: Record<string, string> = { ".json": "application/json", ".txt": "text/plain", ".csv": "text/csv" };
export const dropAccept = (accept: string): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const ext of accept.split(",").map((e) => e.trim().toLowerCase()).filter((e) => /^\.[a-z0-9]{1,8}$/.test(e))) (out[MIME_OF[ext] ?? "application/octet-stream"] ??= []).push(ext);
  return out;
};

const FileInputTag = (t: TagProps) => {
  const { rt, value, set, label } = useBound(t);
  const text = label || "Input file:";
  // With `accept` it is a file of any kind (a tokenizer, say): uploaded to the app, and the field holds its address. Without, it is the host's audio input.
  const accept = typeof t.node.props?.accept === "string" ? dropAccept(t.node.props.accept) : undefined;
  if (accept && Object.keys(accept).length)
    return (
      <Field p={t.p}>
        <SingleFileUpload label={text.replace(/:$/, "")} file={typeof value === "string" && value ? value : undefined} accept={accept} callback={(file) => set(file ?? "")} />
      </Field>
    );
  return (
    <Field p={t.p}>
      <Label className="mb-1 flex items-center gap-2">{text.endsWith(":") ? text : `${text}:`}</Label>
      <AudioInput url={(value as { path?: string } | null)?.path} label={text} callback={(file) => set(toLocalCacheFile(file) ?? null)} filter={rt.sendToFilter} />
    </Field>
  );
};

const ButtonTag = ({ node, p, locals }: TagProps) => {
  const rt = useRuntime() as Runtime;
  const variant = p.variant === "secondary" || p.variant === "ghost" || p.variant === "destructive" ? p.variant : "default";
  const iconOnly = !!node.props?.icon && !(node.children ?? []).length;
  return (
    <Button
      variant={variant}
      size={iconOnly ? "icon" : "default"}
      title={typeof p.title === "string" ? p.title : undefined}
      aria-label={iconOnly && typeof p.title === "string" ? p.title : undefined}
      disabled={p.disabled === true}
      className={cls(p.className)}
      onClick={() => void rt.runAction(node.props?.onClick, locals)}
    >
      <IconByName name={node.props?.icon} />
      <Nodes nodes={node.children} locals={locals} />
    </Button>
  );
};

const TextTag = ({ p }: TagProps) => <span className={cls(p.className)}>{p.value === null || p.value === undefined ? "" : typeof p.value === "object" ? JSON.stringify(p.value) : String(p.value)}</span>;

/** Markdown with no raw HTML, and only same-origin links and images. */
const MarkdownTag = ({ node, p }: TagProps) => (
  // The page's CSS resets headings and paragraphs, so they are styled here, as SimpleMarkdown (what Mirror and Lite draw) styles
  // them; a single line break stays a line break, as in Gradio's Markdown (CommonMark would join the lines).
  <div
    className={cn(
      "text-sm [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_p]:my-2 [&_p]:whitespace-pre-line [&_h1]:mt-2 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:mt-2 [&_h2]:text-base [&_h2]:font-bold [&_h3]:mt-2 [&_h3]:text-sm [&_h3]:font-bold",
      cls(p.className)
    )}
  >
    <ReactMarkdown
      skipHtml
      urlTransform={(url) => (url.startsWith("#") || isSafeUrl(url) ? url : "")}
      components={{
        a: ({ href, children }) => (href ? <a href={href}>{children}</a> : <span>{children}</span>),
        img: ({ src, alt }) => (typeof src === "string" && isSafeUrl(src) ? <img src={src} alt={alt ?? ""} /> : null),
      }}
    >
      {typeof p.value === "string" ? p.value : String(node.props?.value ?? "")}
    </ReactMarkdown>
  </div>
);

/** An image from this origin or an inline data URI; what a template makes of `src` is checked again here. */
const ImageTag = ({ node, p, locals }: TagProps) => {
  const ctx = useCtx(locals);
  const src = tpl(String(node.props?.src ?? ""), ctx);
  return isSafeUrl(src) ? <img src={src} alt={typeof p.alt === "string" ? p.alt : ""} className={cls(p.className)} /> : null;
};

const AudioOutputTag = ({ node, p }: TagProps) => {
  const rt = useRuntime() as Runtime;
  const last = rt.history[0];
  // its own value, else the page's `output` field, else the newest history item's audio
  const own = node.props?.value !== undefined ? p.value : rt.page.output ? getPath(rt.state, rt.page.output) : null;
  const shown = own ?? last?.audio ?? null;
  const audio = typeof shown === "string" ? { url: shown } : shown && typeof shown === "object" ? shown : undefined;
  return <AudioOutput audioOutput={audio as any} label={typeof p.label === "string" && p.label ? p.label : "Output"} funcs={rt.funcs} metadata={last} filter={rt.sendToFilter} className={cls(p.className)} />;
};

const HistoryTag = ({ p }: TagProps) => {
  const rt = useRuntime() as Runtime;
  return <GenerationHistorySimple name={rt.page.title || rt.page.id} historyData={rt.history} setHistoryData={rt.setHistory} funcs={rt.funcs} filter={Array.isArray(p.filter) ? p.filter.map(String) : []} getLabel={labelOf(p.labelKey)} />;
};

/** A history card's label: the first 40 characters of the metadata field (or, without one, the item field) the page names (`labelKey`); without it the card is numbered. */
const labelOf = (key: unknown) =>
  typeof key === "string" && key
    ? (item: any) => {
        const v = item?.metadata?.[key] ?? item?.[key];
        return typeof v === "string" && v ? v.slice(0, 40) : "History";
      }
    : undefined;

/** The host's generation controls (iterations, Generate, Stop). Generate calls the page's `ext:generate` and adds the result to the history. */
const HyperParametersTag = ({ p }: TagProps) => {
  const rt = useRuntime() as Runtime;
  return <HyperParameters genParams={rt.state as any} prefix={rt.page.history ?? rt.page.id} className={cls(p.className)} consumer={(params) => rt.generate(params)} />;
};

const CardTag = ({ node, p, locals }: TagProps) => (
  <Card className={cls(p.className)}>
    {(typeof p.title === "string" && p.title) || (typeof p.description === "string" && p.description) ? (
      <CardHeader className="pb-2">
        {typeof p.title === "string" && p.title ? <CardTitle>{p.title}</CardTitle> : null}
        {typeof p.description === "string" && p.description ? <CardDescription>{p.description}</CardDescription> : null}
      </CardHeader>
    ) : null}
    <CardContent className="space-y-4">
      <Nodes nodes={node.children} locals={locals} />
    </CardContent>
  </Card>
);

const GroupTag = ({ node, p, locals }: TagProps) => (
  <fieldset className={cn("flex flex-col gap-3 rounded-md border p-3", cls(p.className))}>
    {typeof p.title === "string" && p.title ? <legend className="px-1 text-sm font-medium">{p.title}</legend> : null}
    <Nodes nodes={node.children} locals={locals} />
  </fieldset>
);

const AccordionTag = ({ node, p, locals }: TagProps) => (
  <details open={p.open === true} className={cn("rounded-md border p-3", cls(p.className))}>
    <summary className="cursor-pointer text-sm font-medium">{typeof p.title === "string" ? p.title : ""}</summary>
    <div className="mt-3 flex flex-col gap-3">
      <Nodes nodes={node.children} locals={locals} />
    </div>
  </details>
);

const TabsTag = ({ node, p, locals }: TagProps) => {
  const rt = useRuntime() as Runtime;
  const ctx = useCtx(locals);
  const tabs = (node.children ?? []).filter((c): c is PageNode => typeof c !== "string" && c.type === "Tab");
  const bind = typeof node.props?.bind === "string" ? node.props.bind : "";
  const [own, setOwn] = React.useState<string>(String(tabs[0]?.props?.id ?? ""));
  const bound = bind ? getPath(rt.state, bind) : undefined;
  const active = typeof bound === "string" && tabs.some((t) => t.props?.id === bound) ? bound : own;
  const current = tabs.find((t) => t.props?.id === active) ?? tabs[0];
  const choose = (id: string) => (bind ? rt.setPath(bind, id) : setOwn(id));
  return (
    <div className={cn("flex flex-col gap-3", cls(p.className))}>
      <div className="flex gap-1 border-b" role="tablist">
        {tabs.map((t) => (
          <Button key={String(t.props?.id)} role="tab" aria-selected={t === current} variant={t === current ? "secondary" : "ghost"} size="sm" onClick={() => choose(String(t.props?.id))}>
            {tpl(String(t.props?.label ?? ""), ctx)}
          </Button>
        ))}
      </div>
      {current ? <Nodes nodes={current.children} locals={locals} /> : null}
    </div>
  );
};

const SeparatorTag = ({ p }: TagProps) => <hr className={cn("border-border", cls(p.className))} />;

const TAGS: Record<string, React.ComponentType<TagProps>> = {
  Show,
  For,
  Match,
  Case: Nothing,
  Default: Nothing,
  Tab: Nothing,
  Slider: SliderTag,
  NumberInput: NumberInputTag,
  TextInput: TextInputTag,
  TextArea: TextAreaTag,
  Select: SelectTag,
  Radio: RadioTag,
  Toggle: ToggleTag,
  SeedInput: SeedInputTag,
  FileInput: FileInputTag,
  Button: ButtonTag,
  Text: TextTag,
  Markdown: MarkdownTag,
  Image: ImageTag,
  AudioOutput: AudioOutputTag,
  History: HistoryTag,
  HyperParameters: HyperParametersTag,
  Card: CardTag,
  Group: GroupTag,
  Accordion: AccordionTag,
  Tabs: TabsTag,
  Separator: SeparatorTag,
};

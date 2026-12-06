// EJECT: turn the UI an engine serves (Mirror and Lite draw it live from its /config) into plain React code you own and edit.
//   node scripts/zero-gradio/gen-tsx.mjs <config.json> <ComponentName> > <your file>.tsx
// A developer's tool, not a view of the app (the Custom view that used to show these files is retired: it was Lite with a
// frozen copy of the UI). What the result is for is the starting point of a hand-made UI that you ship as the extension's
// Bundled page (documentation/core-rewrite/EXT-PAGES.md) or as an extension of its own.
// Build-time conversion: a Gradio-style /config in, a plain React component out. It imports ../runtime (src/zero-gradio/runtime.tsx:
// the call protocol and a few widgets). What it drops compared with the runtime renderer: the schema, the interpreter and the
// state map. What it keeps: exactly the wiring (inputs, outputs, then-chains) as code you can edit.
import { readFileSync } from "node:fs";

const [, , file, name = "GeneratedTab"] = process.argv;
const cfg = JSON.parse(readFileSync(file, "utf8"));
const comp = new Map(cfg.components.map((c) => [c.id, c]));
const deps = cfg.dependencies;
const J = JSON.stringify;
const hidden = (c) => c.props.visible === false;
const container = new Set(["row", "column", "group", "form", "accordion", "tabitem", "tabs"]);
const isButton = (c) => c.type === "button";
const stateful = (c) =>
  !container.has(c.type) && !isButton(c) && !hidden(c) && c.type !== "markdown" && c.type !== "json";
const initial = (c) => J(c.props.value ?? (c.type === "textbox" ? "" : null));
const attr = (name, v) => (v == null || v === "" ? "" : ` ${name}=${J(v)}`);

const out = [];
const w = (s = "") => out.push(s);

// ---- JSX tree
function jsx(node, d) {
  const c = comp.get(node.id);
  if (!c || hidden(c)) return "";
  const pad = "  ".repeat(d);
  const kids = (node.children ?? [])
    .map((n) => jsx(n, d + 1))
    .filter(Boolean)
    .join("\n");
  const p = c.props;
  const set = `set${c.id}`;
  const label = p.show_label === false || p.container === false ? undefined : p.label;
  switch (c.type) {
    case "row":
      return `${pad}<div className="flex flex-row flex-wrap gap-3 items-start [&>*]:flex-1 [&>*]:min-w-[8rem]">\n${kids}\n${pad}</div>`;
    case "column":
      return `${pad}<div className="flex flex-col gap-3 flex-1 min-w-[16rem]">\n${kids}\n${pad}</div>`;
    case "group":
      return `${pad}<div className="flex flex-col gap-3 rounded-md border p-3">\n${kids}\n${pad}</div>`;
    case "form":
      return kids;
    case "accordion":
      return [
        `${pad}<Accordion type="single" collapsible defaultValue="a" className="rounded-md border px-3">`,
        `${pad}  <AccordionItem value="a" className="border-b-0">`,
        `${pad}    <AccordionTrigger>${p.label}</AccordionTrigger>`,
        `${pad}    <AccordionContent className="flex flex-col gap-3">`,
        kids,
        `${pad}    </AccordionContent>`,
        `${pad}  </AccordionItem>`,
        `${pad}</Accordion>`,
      ].join("\n");
    case "tabs": {
      const tabs = (node.children ?? []).filter((n) => comp.get(n.id)?.type === "tabitem" && !hidden(comp.get(n.id)));
      if (!tabs.length) return "";
      const key = (n) => J(String(n.id));
      return [
        `${pad}<Tabs defaultValue={${key(tabs[0])}}>`,
        `${pad}  <TabsList className="h-auto flex-wrap justify-start">`,
        ...tabs.map((n) => `${pad}    <TabsTrigger value={${key(n)}}>{${J(comp.get(n.id).props.label ?? "Tab")}}</TabsTrigger>`),
        `${pad}  </TabsList>`,
        ...tabs.map((n) =>
          [
            `${pad}  <TabsContent value={${key(n)}} forceMount className="data-[state=inactive]:hidden">`,
            `${pad}    <div className="flex flex-col gap-3">`,
            (n.children ?? []).map((x) => jsx(x, d + 3)).filter(Boolean).join("\n"),
            `${pad}    </div>`,
            `${pad}  </TabsContent>`,
          ].join("\n")
        ),
        `${pad}</Tabs>`,
      ].join("\n");
    }
    case "tabitem": // only reached outside a gr.Tabs: shown in line
      return kids;
    case "markdown":
      return `${pad}<SimpleMarkdown text={${J(p.value ?? "")}} />`;
    case "textbox": {
      const lines = Number(p.lines ?? 1);
      const el =
        lines > 1
          ? `<Textarea rows={${lines}} value={v${c.id}} onChange={(e) => ${set}(e.target.value)} />`
          : `<Input${p.interactive === false ? " readOnly" : ""} value={v${c.id}} onChange={(e) => ${set}(e.target.value)} />`;
      return `${pad}<Field${attr("label", label)}${attr("info", p.info)}>${el}</Field>`;
    }
    case "slider":
      return [
        `${pad}<Field${attr("label", p.label)}>`,
        `${pad}  <div className="flex items-center gap-3">`,
        `${pad}    <Slider min={${p.minimum ?? 0}} max={${p.maximum ?? 100}} step={${p.step ?? 1}} value={[v${c.id}]} onValueChange={([x]) => ${set}(x)} />`,
        `${pad}    <span className="w-10 text-right text-sm tabular-nums">{v${c.id}}</span>`,
        `${pad}  </div>`,
        `${pad}</Field>`,
      ].join("\n");
    case "checkbox":
      return [
        `${pad}<div className="flex items-center gap-2">`,
        `${pad}  <Switch checked={!!v${c.id}} onCheckedChange={${set}} />`,
        `${pad}  <Label>${p.label}</Label>`,
        `${pad}</div>`,
      ].join("\n");
    case "dropdown":
    case "radio":
      return [
        `${pad}<Field${attr("label", p.label)}${attr("info", p.info)}>`,
        `${pad}  <Choice options={OPTIONS_${c.id}} value={v${c.id}} onChange={${set}} />`,
        `${pad}</Field>`,
      ].join("\n");
    case "button": {
      const variant = { stop: "destructive", secondary: "secondary" }[p.variant] ?? "default";
      return `${pad}<Button className="w-full" variant=${J(variant)} disabled={busy || p${c.id}.interactive === false} onClick={on${c.id}}>{p${c.id}.value ?? ${J(p.value)}}</Button>`;
    }
    case "audio":
      return [
        `${pad}<Field${attr("label", p.label)}>`,
        `${pad}  {v${c.id} ? <audio controls autoPlay src={fileUrl(base, v${c.id})!} className="w-full" /> : <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">no audio yet</div>}`,
        `${pad}</Field>`,
      ].join("\n");
    default:
      return `${pad}{/* unsupported: ${c.type} */}`;
  }
}

// ---- one async function per dependency, chained by trigger_after
const outputsOf = (d) =>
  d.outputs
    .map((id, k) => ({ c: comp.get(id), k }))
    .filter(({ c }) => c && !hidden(c) && (stateful(c) || isButton(c)));

function runFn(d) {
  const ins = d.inputs.map((i) => `S.v${i}`).join(", "); // S, not state: a then-chain must see what the step before wrote
  const lines = outputsOf(d).map(({ c, k }) =>
    isButton(c)
      ? `    if (r[${k}]) set_p${c.id}((o: any) => ({ ...o, ...patch(r[${k}]) }));`
      : `    set${c.id}(r[${k}]);`
  );
  return [
    `  const run${d.id} = async () => {`,
    `    const r = await callApi(base, ${J(d.api_name)}, [${ins}], { progress: setProgress, info: setNote });`,
    lines.join("\n") || "    void r;",
    `  };`,
  ].join("\n");
}
const chain = (d) => [d.id, ...deps.filter((n) => n.trigger_after === d.id).flatMap(chain)];

const buttons = cfg.components.filter((c) => isButton(c) && !hidden(c));
const states = cfg.components.filter(stateful);
const opts = cfg.components.filter((c) => (c.type === "dropdown" || c.type === "radio") && !hidden(c));

w(`// GENERATED by frontend/scripts/zero-gradio/gen-tsx.mjs from a /config of ${cfg.version}. Edit freely: this file is yours now.`);
w(`import React, { useRef, useState } from "react";`);
for (const [n, f] of [
  ["Button", "button"],
  ["Input", "input"],
  ["Textarea", "textarea"],
  ["Label", "label"],
  ["Slider", "slider"],
  ["Switch", "switch"],
  ["Progress", "progress"],
])
  w(`import { ${n} } from "@/components/ui/${f}";`);
w(`import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";`);
if (cfg.components.some((c) => c.type === "tabs")) w(`import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";`);
w(`import { SimpleMarkdown } from "@/components/SimpleMarkdown";`);
w(`import { callApi, fileUrl, Field, Choice, type Progress as P } from "../runtime";`);
w();
for (const c of opts) w(`const OPTIONS_${c.id}: [string, any][] = ${J(c.props.choices)};`);
w(`const patch = ({ __type__, ...rest }: any) => rest; // a handler that returns gr.Button(...) changes its props`);
w();
w(`export default ${name};`);
w(`export function ${name}({ base }: { base: string }) {`);
w(`  // latest values, read by the handlers (React state alone would be stale inside a then-chain)`);
w(`  const S = useRef<Record<string, any>>({ ${states.map((c) => `v${c.id}: ${initial(c)}`).join(", ")} }).current;`);
for (const c of states) {
  w(`  const [v${c.id}, _set${c.id}] = useState<any>(S.v${c.id}); // ${c.type}${c.props.label ? ` "${c.props.label}"` : ""}`);
  w(`  const set${c.id} = (x: any) => { S.v${c.id} = x; _set${c.id}(x); };`);
}
for (const c of buttons) w(`  const [p${c.id}, set_p${c.id}] = useState<any>({}); // button "${c.props.value}"`);
w(`  const [busy, setBusy] = useState(false);`);
w(`  const [progress, setProgress] = useState<P | null>(null);`);
w(`  const [note, setNote] = useState("");`);
w();
for (const d of deps.filter((d) => d.backend_fn && d.api_name)) {
  w(runFn(d));
  w();
}
w(`  const guard = (fns: (() => Promise<void>)[]) => async () => {`);
w(`    setBusy(true);`);
w(`    try {`);
w(`      for (const f of fns) await f();`);
w(`    } catch (e: any) {`);
w(`      setNote("error: " + e.message);`);
w(`    } finally {`);
w(`      setBusy(false);`);
w(`      setProgress(null);`);
w(`    }`);
w(`  };`);
for (const d of deps.filter((d) => d.trigger_after == null && d.targets[0]?.[0] != null)) {
  const [id, ev] = d.targets[0];
  const ids = chain(d);
  w(`  const on${id} = guard([${ids.map((i) => `run${i}`).join(", ")}]); // ${ev}: ${ids.map((i) => deps[i].api_name).join(" -> ")}`);
}
w();
w(`  return (`);
w(`    <div className="flex flex-col gap-3">`);
w((cfg.layout.children ?? []).map((n) => jsx(n, 3)).filter(Boolean).join("\n"));
w(`      {progress && (`);
w(`        <div className="flex flex-col gap-1 text-xs">`);
w(`          {progress.desc}`);
w(`          <Progress value={(progress.fraction ?? 0) * 100} />`);
w(`        </div>`);
w(`      )}`);
w(`      {note && <div className="text-xs">{note}</div>}`);
w(`    </div>`);
w(`  );`);
w(`}`);
process.stdout.write(out.join("\n") + "\n");

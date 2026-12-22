import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge as FlowEdge,
  type FitViewOptions,
} from "@xyflow/react";
import {
  CircleHelpIcon,
  DownloadIcon,
  MaximizeIcon,
  MinimizeIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlayIcon,
  SquareIcon,
  Trash2Icon,
  UploadIcon,
  WandSparklesIcon,
  XIcon,
} from "lucide-react";
import React from "react";
import { Button } from "../../components/ui/button";
import { DownloadNotice } from "../../components/DownloadNotice";
import { cn } from "../../lib/utils";
import { useTheme } from "../../lib/theme";
import { ResultCache } from "../cache";
import { runGraph } from "../execute";
import {
  fromFlow,
  hydrate,
  newId,
  parseGraph,
  serializeGraph,
  toFlow,
  type ModuleNode,
} from "../graphIo";
import { autoLayout, suggestPosition } from "../layout";
import { registerBuiltinNodes } from "../nodes";
import { defaultParams, getNodeDef, listNodeDefs } from "../registry";
import { templates } from "../templates";
import type { NodeState, Params, Value } from "../types";
import { canConnect, hasCycle } from "../validate";
import { CategoryIcon } from "./categoryIcons";
import { TemplatesMenu } from "./TemplatesMenu";
import { ChainContext, type ChainContextValue } from "./ChainContext";
import { ModuleNodeView, TYPE_COLOR } from "./ModuleNode";

registerBuiltinNodes();

const STORAGE_KEY = "tts-generation-webui__chains.current.v1";
const nodeTypes = { module: ModuleNodeView };
// The canvas and minimap use the app's tokens (see globals.css), so they match the page in both themes.
const FLOW_COLORS = {
  "--xy-background-color": "hsl(var(--muted))",
  "--xy-minimap-background-color": "hsl(var(--card))",
} as React.CSSProperties;

const readSaved = () => {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return null;
    const r = parseGraph(text);
    return r.ok ? r.graph : null;
  } catch {
    return null;
  }
};

const CATEGORIES = ["Source", "Generate", "Convert", "Process", "Output"] as const;

const floating =
  "rounded-lg border bg-background/95 shadow-lg backdrop-blur-sm supports-backdrop-filter:bg-background/80";

const Palette = ({
  onAdd,
  open,
  onToggle,
  maxHeight,
}: {
  onAdd: (type: string) => void;
  open: boolean;
  onToggle: () => void;
  /** The list scrolls inside this; a percentage would have no height to refer to inside a panel. */
  maxHeight: string;
}) => {
  const [q, setQ] = React.useState("");
  const defs = listNodeDefs().filter((d) =>
    `${d.label} ${d.category}`.toLowerCase().includes(q.toLowerCase())
  );
  if (!open) {
    return (
      <Button
        variant="outline"
        size="sm"
        className={cn(floating, "gap-1.5")}
        aria-expanded={false}
        onClick={onToggle}
      >
        <PanelLeftOpenIcon className="h-4 w-4" />
        Nodes
      </Button>
    );
  }
  return (
    <aside
      aria-label="Add a node"
      className={cn(floating, "flex w-52 flex-col gap-2 overflow-y-auto p-2")}
      style={{ maxHeight }}
    >
      <div className="flex items-center gap-1">
        <input
          type="search"
          aria-label="Search nodes"
          placeholder="Search nodes"
          className="min-w-0 flex-1 rounded-sm border border-input bg-background px-2 py-1 text-sm"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button
          type="button"
          aria-label="Fold the node list"
          title="Fold the node list"
          aria-expanded
          onClick={onToggle}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent"
        >
          <PanelLeftCloseIcon className="h-4 w-4" />
        </button>
      </div>
      {CATEGORIES.map((cat) => {
        const items = defs.filter((d) => d.category === cat);
        if (!items.length) return null;
        return (
          <div key={cat} className="flex flex-col gap-1">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
              <CategoryIcon category={cat} className="h-3.5 w-3.5" />
              {cat}
            </h3>
            {items.map((d) => (
              <button
                key={d.type}
                type="button"
                className="rounded-sm border px-2 py-1 text-left text-sm hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onAdd(d.type)}
              >
                {d.label}
              </button>
            ))}
          </div>
        );
      })}
    </aside>
  );
};

const HINT =
  "Cables run left to right. Drag from a dot to another node's dot of the same colour. Audio from the browser nodes (Gain, Trim, Fade, Join, Mix) is uploaded before a server node uses it.";

/** A small flag kept in this browser (palette folded, hint dismissed). Storage can be off. */
const useStoredFlag = (key: string, initial: boolean) => {
  const [value, setValue] = React.useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? initial : v === "1";
    } catch {
      return initial;
    }
  });
  const set = React.useCallback(
    (next: boolean) => {
      setValue(next);
      try {
        localStorage.setItem(key, next ? "1" : "0");
      } catch {
        /* storage is off */
      }
    },
    [key]
  );
  return [value, set] as const;
};

const Editor = () => {
  const initial = React.useMemo(
    () => hydrate(readSaved() ?? templates[0].graph),
    []
  );
  const flow0 = React.useMemo(() => toFlow(initial), [initial]);
  const [nodes, setNodes, onNodesChange] = useNodesState<ModuleNode>(flow0.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>(flow0.edges);
  const [states, setStates] = React.useState<Record<string, NodeState>>({});
  const [outputs, setOutputs] = React.useState<Record<string, Record<string, Value>>>({});
  const [running, setRunning] = React.useState(false);
  const [problems, setProblems] = React.useState<string[]>([]);
  const cache = React.useRef(new ResultCache());
  const abort = React.useRef<AbortController | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const rf = useReactFlow();
  const { theme } = useTheme();
  const [full, setFull] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = useStoredFlag("tts-chains-palette-open", false);
  const [hintOpen, setHintOpen] = useStoredFlag("tts-chains-hint-open", true);

  // Fit the chain into the part of the canvas the floating panels leave free.
  const fitOptions = React.useMemo<FitViewOptions>(
    () => ({
      padding: {
        top: "72px",
        right: "24px",
        bottom: "56px",
        left: paletteOpen ? "232px" : "24px",
      },
      maxZoom: 1,
    }),
    [paletteOpen]
  );
  const fit = React.useCallback(
    (duration = 0) => rf.fitView({ ...fitOptions, duration }),
    [rf, fitOptions]
  );

  // Fullscreen: Esc leaves it, the page behind does not scroll, and the canvas refits.
  React.useEffect(() => {
    const t = setTimeout(() => fit(150), 80);
    if (!full) return () => clearTimeout(t);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [full]);

  // Save as you go. Storage can be blocked, so a failure is not an error.
  React.useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, serializeGraph(fromFlow(nodes, edges)));
      } catch {
        /* storage is off */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [nodes, edges]);

  const connected = React.useMemo(
    () => new Set(edges.map((e) => `${e.target}:${e.targetHandle}`)),
    [edges]
  );

  const valueAt = React.useCallback(
    (nodeId: string, port: string): Value => {
      const e = edges.find((x) => x.target === nodeId && x.targetHandle === port);
      return e ? outputs[e.source]?.[e.sourceHandle ?? ""] : undefined;
    },
    [edges, outputs]
  );

  const setParam = React.useCallback(
    (id: string, key: string, value: Params[string]) =>
      setNodes((ns) =>
        ns.map((n) =>
          n.id === id
            ? { ...n, data: { ...n.data, params: { ...n.data.params, [key]: value } } }
            : n
        )
      ),
    [setNodes]
  );
  const toggleBypass = React.useCallback(
    (id: string) =>
      setNodes((ns) =>
        ns.map((n) =>
          n.id === id ? { ...n, data: { ...n.data, bypass: !n.data.bypass } } : n
        )
      ),
    [setNodes]
  );
  const removeNode = React.useCallback(
    (id: string) => {
      setNodes((ns) => ns.filter((n) => n.id !== id));
      setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
      cache.current.delete(id);
    },
    [setNodes, setEdges]
  );

  const portType = React.useCallback(
    (nodeId: string, port: string | null | undefined, side: "in" | "out") => {
      const n = nodes.find((x) => x.id === nodeId);
      const def = n && getNodeDef(n.data.type);
      return port && def
        ? (side === "in" ? def.inputs : def.outputs)[port]?.type
        : undefined;
    },
    [nodes]
  );

  const isValidConnection = React.useCallback(
    (c: Connection | FlowEdge) => {
      if (c.source === c.target) return false;
      const a = portType(c.source, c.sourceHandle, "out");
      const b = portType(c.target, c.targetHandle, "in");
      if (!a || !b || !canConnect(a, b)) return false;
      const candidate = fromFlow(nodes, [
        ...edges.filter(
          (e) => !(e.target === c.target && e.targetHandle === c.targetHandle)
        ),
        { id: "candidate", source: c.source, target: c.target, sourceHandle: c.sourceHandle, targetHandle: c.targetHandle },
      ]);
      return !hasCycle(candidate);
    },
    [nodes, edges, portType]
  );

  const onConnect = React.useCallback(
    (c: Connection) =>
      setEdges((es) =>
        addEdge(
          { ...c, id: newId("e") },
          // an input takes one cable: a new one replaces the old
          es.filter((e) => !(e.target === c.target && e.targetHandle === c.targetHandle))
        )
      ),
    [setEdges]
  );

  const styledEdges = React.useMemo(
    () =>
      edges.map((e) => {
        const t = portType(e.source, e.sourceHandle, "out");
        return {
          ...e,
          animated: states[e.source]?.status === "running",
          style: { stroke: t ? TYPE_COLOR[t] : "#9ca3af", strokeWidth: 2.5 },
        };
      }),
    [edges, portType, states]
  );

  const addNode = (type: string) => {
    const def = getNodeDef(type);
    if (!def) return;
    const id = newId();
    // computed from the latest list, so quick repeated clicks do not overlap
    setNodes((ns) => [
      ...ns,
      {
        id,
        type: "module",
        position: suggestPosition(
          def,
          ns.map((n) => ({ ...n.position, height: n.measured?.height }))
        ),
        data: { type, params: defaultParams(def) },
      },
    ]);
    // the node is measured on its first paint; then bring it into view
    setTimeout(() => fit(200), 120);
  };

  const loadGraph = (g: ReturnType<typeof hydrate>) => {
    const f = toFlow(g);
    setNodes(f.nodes);
    setEdges(f.edges);
    setStates({});
    setOutputs({});
    setProblems([]);
    cache.current.clear();
    setTimeout(() => fit(), 50);
  };

  const run = async () => {
    const graph = fromFlow(nodes, edges);
    const ac = new AbortController();
    abort.current = ac;
    setRunning(true);
    setProblems([]);
    setStates({});
    try {
      const r = await runGraph(graph, {
        signal: ac.signal,
        cache: cache.current,
        onState: (id, s) => setStates((x) => ({ ...x, [id]: s })),
        onOutputs: (id, o) => setOutputs((x) => ({ ...x, [id]: o })),
      });
      if (r.problems) setProblems(r.problems);
    } finally {
      setRunning(false);
      abort.current = null;
    }
  };

  const exportFile = () => {
    const blob = new Blob([serializeGraph(fromFlow(nodes, edges))], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "chain.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importFile = async (file?: File) => {
    if (!file) return;
    const r = parseGraph(await file.text());
    if (!r.ok) {
      setProblems(["Could not open that file:", ...r.problems]);
      return;
    }
    loadGraph(r.graph);
  };

  const confirmReplace = () =>
    nodes.length === 0 || window.confirm("Replace the current chain?");

  const layout = () => {
    const heights = Object.fromEntries(
      nodes.flatMap((n) => (n.measured?.height ? [[n.id, n.measured.height]] : []))
    );
    const pos = autoLayout(fromFlow(nodes, edges), getNodeDef, heights);
    setNodes((ns) => ns.map((n) => (pos[n.id] ? { ...n, position: pos[n.id] } : n)));
    setTimeout(() => fit(), 50);
  };

  const ctx: ChainContextValue = {
    states,
    outputs,
    connected,
    valueAt,
    setParam,
    toggleBypass,
    removeNode,
    running,
  };

  const iconButton =
    "flex h-9 w-9 items-center justify-center rounded-md border bg-background/95 shadow-lg backdrop-blur-sm hover:bg-accent";

  return (
    <ChainContext.Provider value={ctx}>
      <div
        className={cn(
          "relative w-full overflow-hidden bg-muted",
          full
            ? "fixed inset-0 z-100"
            : "min-h-[520px] flex-1 border-y"
        )}
      >
        <div className="absolute inset-0">
        <ReactFlow
          nodes={nodes}
          edges={styledEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          isValidConnection={isValidConnection}
          fitView
          fitViewOptions={fitOptions}
          minZoom={0.2}
          maxZoom={1.5}
          snapToGrid
          snapGrid={[20, 20]}
          deleteKeyCode={["Backspace", "Delete"]}
          proOptions={{ hideAttribution: false }}
          // xyflow colours itself with light-dark() and, without a .light/.dark class, follows the OS, not the toggle.
          className={theme}
          style={FLOW_COLORS}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} />
          <Controls showInteractive={false} fitViewOptions={fitOptions} style={{ margin: 12 }} />
          <MiniMap pannable zoomable ariaLabel="Chain overview" style={{ margin: 12 }} />

          <Panel
            position="top-left"
            style={{ margin: 12, maxWidth: "calc(100% - 7rem)", zIndex: 10 }}
            className={cn(floating, "flex flex-wrap items-center gap-1.5 p-1.5")}
          >
            <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Chain actions">
              <Button size="sm" className="gap-1.5" onClick={run} disabled={running || nodes.length === 0}>
                <PlayIcon className="h-4 w-4" />
                {running ? "Running…" : "Run chain"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => abort.current?.abort()}
                disabled={!running}
              >
                <SquareIcon className="h-4 w-4" />
                Stop
              </Button>
              <TemplatesMenu
                templates={templates}
                disabled={running}
                onPick={(tpl) => {
                  if (confirmReplace()) loadGraph(hydrate(tpl.graph));
                }}
              />
              <Button size="sm" variant="outline" className="gap-1.5" onClick={layout} disabled={running}>
                <WandSparklesIcon className="h-4 w-4" />
                Tidy up
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={exportFile}>
                <DownloadIcon className="h-4 w-4" />
                Export
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => fileInput.current?.click()}
                disabled={running}
              >
                <UploadIcon className="h-4 w-4" />
                Import
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  importFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={running || nodes.length === 0}
                onClick={() => {
                  if (window.confirm("Remove everything from the chain?")) loadGraph({ version: 1, nodes: [], edges: [] });
                }}
              >
                <Trash2Icon className="h-4 w-4" />
                Clear
              </Button>
            </div>
            <DownloadNotice busy={running} className="basis-full px-1" />
          </Panel>

          <Panel position="top-right" style={{ margin: 12 }} className="flex gap-2">
            <button
              type="button"
              className={iconButton}
              aria-label="Show the hint"
              aria-pressed={hintOpen}
              title="How cables work"
              onClick={() => setHintOpen(!hintOpen)}
            >
              <CircleHelpIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={full ? "Exit fullscreen" : "Fullscreen"}
              title={full ? "Exit fullscreen (Esc)" : "Fullscreen"}
              onClick={() => setFull(!full)}
            >
              {full ? <MinimizeIcon className="h-4 w-4" /> : <MaximizeIcon className="h-4 w-4" />}
            </button>
          </Panel>

          <Panel position="top-left" style={{ margin: 12, marginTop: 64 }}>
            <Palette
              onAdd={addNode}
              open={paletteOpen}
              onToggle={() => setPaletteOpen(!paletteOpen)}
              maxHeight={full ? "calc(100vh - 11rem)" : "calc(max(80vh, 520px) - 11rem)"}
            />
          </Panel>

          <Panel
            position="bottom-center"
            style={{ margin: 12, width: "min(36rem, calc(100% - 26rem))", minWidth: "16rem" }}
            className="flex flex-col gap-2"
          >
            {problems.length > 0 && (
              <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-2 text-sm text-red-800 shadow-lg">
                <ul className="list-disc pl-5">
                  {problems.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
            {hintOpen && (
              <p className={cn(floating, "flex items-start gap-2 p-2.5 pr-2 text-xs text-muted-foreground")}>
                <span className="flex-1">{HINT}</span>
                <button
                  type="button"
                  aria-label="Hide the hint"
                  title="Hide the hint"
                  onClick={() => setHintOpen(false)}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm hover:bg-accent"
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              </p>
            )}
          </Panel>
        </ReactFlow>
        </div>
        {nodes.length === 0 && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-muted-foreground">
            Add a node from the list, or pick a template.
          </p>
        )}
      </div>
    </ChainContext.Provider>
  );
};

export const ChainsEditor = () => (
  <ReactFlowProvider>
    <Editor />
  </ReactFlowProvider>
);

export default ChainsEditor;

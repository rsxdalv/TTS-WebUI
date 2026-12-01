import React from "react";
import { CopyIcon, RefreshCwIcon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { errorText, goGetJson } from "../../functions/goData";
import { consoleLines, emptyConsoleText, isNeverStarted, lastLines, logsPath, type EngineVariant } from "./consoleModel";

/**
 * What an engine printed, read from the app (GET /api/go-data/engines/<pkg>/logs): the console under the engine's Settings, and
 * the tail under the banner that says it did not start. `everyMs` reloads while the engine is starting or running.
 */
export function useEngineLog(base: string, variant: EngineVariant, enabled: boolean, tail: number, everyMs?: number) {
  const [lines, setLines] = React.useState<string[] | null>(null);
  const [problem, setProblem] = React.useState("");
  const load = React.useCallback(async () => {
    try {
      const a = await goGetJson<{ lines?: string[] }>(logsPath(base, variant, tail));
      setLines(a.lines ?? []);
      setProblem("");
    } catch (e) {
      const why = errorText(e);
      if (isNeverStarted(why)) {
        setLines([]);
        setProblem("");
      } else setProblem(why);
    }
  }, [base, variant, tail]);
  React.useEffect(() => {
    if (!enabled) return;
    setLines(null);
    void load();
    if (!everyMs) return;
    const timer = setInterval(load, everyMs);
    return () => clearInterval(timer);
  }, [enabled, load, everyMs]);
  return { lines, problem, reload: load };
}

/** The console of the engine settings: the Gradio engine's output, or the shim's, with Refresh and Copy. */
export function EngineConsole({ base, live, initial = "gradio" }: { base: string; live: boolean; initial?: EngineVariant }) {
  const [variant, setVariant] = React.useState<EngineVariant>(initial);
  const { lines, problem, reload } = useEngineLog(base, variant, true, 400, live ? 2000 : undefined);
  const box = React.useRef<HTMLPreElement>(null);
  // new output: scroll to the end, as a terminal does
  React.useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);
  const drawn = consoleLines(lines ?? []);
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3" data-testid="engine-console">
      <div className="flex flex-wrap items-center gap-2">
        <div className="text-sm font-medium">Console</div>
        <div className="ml-auto flex items-center gap-1">
          {(["gradio", "shim"] as const).map((v) => (
            <Button key={v} size="sm" variant={variant === v ? "secondary" : "ghost"} aria-pressed={variant === v} onClick={() => setVariant(v)}>
              {v === "gradio" ? "Gradio engine" : "Gradio-free shim"}
            </Button>
          ))}
          <Button size="sm" variant="ghost" title="Reload the output" aria-label="Reload the output" onClick={() => void reload()}>
            <RefreshCwIcon className="h-3.5 w-3.5" aria-hidden />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="Copy the output"
            aria-label="Copy the output"
            disabled={drawn.length === 0}
            onClick={() => void navigator.clipboard?.writeText(drawn.map((l) => l.text).join("\n"))}
          >
            <CopyIcon className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      </div>
      {problem ? (
        <p className="text-xs text-red-600 dark:text-red-400">The output could not be read: {problem}</p>
      ) : lines && lines.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyConsoleText(variant)}</p>
      ) : (
        <pre ref={box} className="max-h-72 overflow-auto rounded bg-muted p-2 text-xs leading-snug" data-testid="engine-console-output">
          {drawn.map((l, i) => (
            <div key={i} className={l.stderr ? "whitespace-pre-wrap break-all text-red-700 dark:text-red-300" : "whitespace-pre-wrap break-all"}>
              {l.text}
            </div>
          ))}
        </pre>
      )}
      <p className="text-xs text-muted-foreground">What the engine printed since the app started, newest last. Only this computer can read it.</p>
    </div>
  );
}

/** The last lines under "did not start": usually the line that says why (an import that failed, a missing file). */
export function EngineFailureTail({ base, variant, onOpenConsole }: { base: string; variant: EngineVariant; onOpenConsole: () => void }) {
  const { lines } = useEngineLog(base, variant, true, 40);
  const tail = consoleLines(lastLines(lines ?? [], 8));
  if (tail.length === 0) return null;
  return (
    <div className="mt-2 flex flex-col gap-1" data-testid="engine-failure-tail">
      <pre className="max-h-40 overflow-auto rounded bg-red-100 p-2 text-xs leading-snug text-red-900 dark:bg-red-900/40 dark:text-red-100">
        {tail.map((l) => l.text).join("\n")}
      </pre>
      <button type="button" className="self-start text-xs underline" onClick={onOpenConsole}>
        Open the console
      </button>
    </div>
  );
}

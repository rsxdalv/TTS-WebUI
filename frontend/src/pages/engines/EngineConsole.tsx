import React from "react";
import { ChevronRightIcon, CopyIcon, MaximizeIcon, RefreshCwIcon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../components/ui/dialog";
import { errorText, goGetJson } from "../../functions/goData";
import { consoleLines, emptyConsoleText, isNeverStarted, lastLines, logsPath, type EngineVariant } from "./consoleModel";

/**
 * What an engine printed, read from the app (GET /api/go-data/engines/<pkg>/logs): the console of each backend under the engine's Settings, and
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

/** The output box: the lines, newest last, scrolled to the end as a terminal does; the empty and the unreadable cases are said inside it. */
function ConsoleBox({ lines, problem, variant, className }: { lines: string[] | null; problem: string; variant: EngineVariant; className: string }) {
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);
  const drawn = consoleLines(lines ?? []);
  return (
    <div ref={box} className={`overflow-auto rounded bg-muted p-2 font-mono text-xs leading-snug ${className}`} data-testid="engine-console-output">
      {problem ? (
        <div className="text-red-600 dark:text-red-400">The output could not be read: {problem}</div>
      ) : lines && lines.length === 0 ? (
        <div className="font-sans italic text-muted-foreground">{emptyConsoleText(variant)}</div>
      ) : (
        drawn.map((l, i) => (
          <div key={i} className={l.stderr ? "whitespace-pre-wrap break-all text-red-700 dark:text-red-300" : "whitespace-pre-wrap break-all"}>
            {l.text}
          </div>
        ))
      )}
    </div>
  );
}

/**
 * What one backend printed, under its row in the engine settings: folded away or open, with Refresh, Copy and Full screen.
 * Reads the output only while it is open or in full screen.
 */
export function BackendConsole({ base, variant, live, title, defaultOpen = false }: { base: string; variant: EngineVariant; live: boolean; title: string; defaultOpen?: boolean }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const [full, setFull] = React.useState(false);
  const { lines, problem, reload } = useEngineLog(base, variant, open || full, 400, live ? 2000 : undefined);
  const drawn = consoleLines(lines ?? []);
  return (
    <div className="flex flex-col gap-1.5" data-testid={`engine-console-${variant}`}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronRightIcon className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />
          Console
        </button>
        {open && (
          <div className="ml-auto flex items-center">
            <Button size="icon" variant="ghost" className="h-6 w-6" title="Reload the output" aria-label="Reload the output" onClick={() => void reload()}>
              <RefreshCwIcon className="h-3 w-3" aria-hidden />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-6 w-6"
              title="Copy the output"
              aria-label="Copy the output"
              disabled={drawn.length === 0}
              onClick={() => void navigator.clipboard?.writeText(drawn.map((l) => l.text).join("\n"))}
            >
              <CopyIcon className="h-3 w-3" aria-hidden />
            </Button>
            <Button size="icon" variant="ghost" className="h-6 w-6" title="Full screen" aria-label="Show the console in full screen" onClick={() => setFull(true)}>
              <MaximizeIcon className="h-3 w-3" aria-hidden />
            </Button>
          </div>
        )}
      </div>
      {open && <ConsoleBox lines={lines} problem={problem} variant={variant} className="max-h-60" />}
      <Dialog open={full} onOpenChange={setFull}>
        <DialogContent className="flex h-[90vh] w-[95vw] max-w-[95vw] flex-col gap-3 p-4">
          <DialogTitle className="pr-8 text-sm">{title} console</DialogTitle>
          <DialogDescription className="sr-only">What {title} printed since the app started, newest last.</DialogDescription>
          <ConsoleBox lines={lines} problem={problem} variant={variant} className="min-h-0 flex-1" />
        </DialogContent>
      </Dialog>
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

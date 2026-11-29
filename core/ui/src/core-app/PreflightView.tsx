// PreflightView: runs POST /api/steps/preflight, shows check results and fix buttons.
// As a step (old env) it gates the install; as a panel (Extensions) it only informs.
import { useState, useEffect } from "react";
import { client } from "./client";

interface PreflightCheck {
  id: string;
  status: "pass" | "warn" | "fail";
  message?: string;
  fix_action?: string;
}

interface PreflightResponse {
  checks: PreflightCheck[];
  ok: boolean;
}

interface FixResponse {
  ok: boolean;
  message?: string;
}

interface PreflightViewProps {
  onComplete?: () => void;
  variant?: "step" | "panel";
}

// The Extensions panel keeps its last answer for the rest of the page session, so
// opening the tab again does not run the checks again.
let panelCache: PreflightResponse | null = null;

export function PreflightView({ onComplete, variant = "step" }: PreflightViewProps) {
  const panel = variant === "panel";
  const [checks, setChecks] = useState<PreflightCheck[]>(() => (panel ? (panelCache?.checks ?? []) : []));
  const [ok, setOk] = useState(() => (panel ? (panelCache?.ok ?? false) : false));
  const [loading, setLoading] = useState(false);
  const [fixMessages, setFixMessages] = useState<Record<string, string>>({});
  // The panel is folded until the checks have been run, and then open only if something
  // needs a look; a click on its title overrides that (opening it the first time runs them).
  const [open, setOpen] = useState<boolean | null>(null);

  async function runChecks() {
    setLoading(true);
    setFixMessages({});
    try {
      const r = await client("/api/steps/preflight", { method: "POST" });
      if (!r.ok) {
        const text = await r.text();
        setChecks([{ id: "error", status: "fail", message: `Server error ${r.status}: ${text}` }]);
        setOk(false);
        return;
      }
      const data = (await r.json()) as PreflightResponse;
      if (panel) panelCache = data;
      setChecks(data.checks);
      setOk(data.ok);
      if (data.ok) {
        onComplete?.();
      }
    } catch (e: unknown) {
      setChecks([{ id: "error", status: "fail", message: e instanceof Error ? e.message : String(e) }]);
      setOk(false);
    } finally {
      setLoading(false);
    }
  }

  async function runFix(fixAction: string, id: string) {
    try {
      const r = await client(`/api/steps/preflight/fix/${fixAction}`, { method: "POST" });
      const data = (await r.json()) as FixResponse;
      setFixMessages((prev) => ({ ...prev, [id]: data.message ?? (data.ok ? "Fixed!" : "Failed.") }));
    } catch (e: unknown) {
      setFixMessages((prev) => ({ ...prev, [id]: e instanceof Error ? e.message : String(e) }));
    }
  }

  // The setup step runs them when it is shown; the Extensions panel only when asked.
  useEffect(() => {
    if (!panel) void runChecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const statusIcon = (status: PreflightCheck["status"]) => {
    if (status === "pass") return <span className="text-green-600 dark:text-green-400">✓</span>;
    if (status === "warn") return <span className="text-yellow-500">⚠</span>;
    return <span className="text-red-600 dark:text-red-400">✗</span>;
  };

  const LABELS: Record<string, string> = {
    SpacesInPath: "No spaces in the install path",
    System32InPath: "Not installed inside System32",
    ExFAT: "Drive is not exFAT",
    LongPaths: "Windows long paths",
    ConflictingConda: "No other conda in the way",
    MSVC: "C++ build tools (MSVC)",
    GCC: "C++ compiler (gcc)",
  };
  const readableId = (id: string) =>
    LABELS[id] ?? id.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase()).trim();

  const allPass = checks.length > 0 && checks.every((c) => c.status === "pass");
  const attention = checks.filter((c) => c.status !== "pass").length;
  // Folded until there is an answer, then open only if something needs a look.
  const expanded = !panel || (open ?? (checks.length > 0 && !allPass));
  const summary =
    checks.length === 0
      ? loading
        ? "checking…"
        : "not run yet"
      : allPass
        ? "all passed"
        : `${attention} to look at`;

  return (
    <div
      className={`rounded-xl border bg-white dark:bg-gray-900 ${expanded ? "p-4" : "px-4 py-2"} ${
        panel ? "border-gray-200 dark:border-gray-800" : "border-blue-400 dark:border-blue-600"
      }`}
    >
      {panel ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            setOpen(!expanded);
            if (!expanded && checks.length === 0 && !loading) void runChecks();
          }}
          className="font-medium text-sm mb-1 text-left cursor-pointer"
        >
          {expanded ? "▾" : "▸"} System checks
          {summary && (
            <span className="font-normal text-xs text-gray-500 dark:text-gray-400"> · {summary}</span>
          )}
        </button>
      ) : (
        <div className="font-medium text-sm mb-1">System Pre-flight Checks</div>
      )}
      {expanded && (
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          {panel
            ? "Things on this machine that can make an install or a build fail. They only inform: nothing is blocked."
            : "Verify system requirements before installation."}
        </p>
      )}

      {expanded && loading && checks.length === 0 && (
        <p className="text-xs text-gray-500 dark:text-gray-400">Running checks…</p>
      )}

      {expanded && checks.length > 0 && (
        <div className="flex flex-col gap-3 mb-4">
          {checks.map((c) => (
            <div key={c.id}>
              <div className="flex items-center gap-2 text-sm">
                {statusIcon(c.status)}
                <span className="font-medium">{readableId(c.id)}</span>
              </div>
              {c.message && (
                <p className="ml-5 text-xs text-gray-500 dark:text-gray-400 mt-0.5">{c.message}</p>
              )}
              {fixMessages[c.id] && (
                <p className="ml-5 text-xs text-yellow-600 dark:text-yellow-400 mt-0.5">
                  {fixMessages[c.id]}
                </p>
              )}
              {c.fix_action && (
                <button
                  onClick={() => void runFix(c.fix_action!, c.id)}
                  className="ml-5 mt-1 text-xs px-2 py-1 rounded bg-yellow-100 dark:bg-yellow-900 text-yellow-800 dark:text-yellow-200 hover:bg-yellow-200 dark:hover:bg-yellow-800 cursor-pointer"
                >
                  Fix
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {expanded && panel && ok && allPass && (
        <p className="text-xs text-green-600 dark:text-green-400 mb-3">All checks passed.</p>
      )}

      {!panel && !ok && checks.length > 0 && (
        <p className="text-xs text-red-600 dark:text-red-400 mb-3">
          Fix the issues above to continue.
        </p>
      )}

      {expanded && (
        <button
          onClick={() => void runChecks()}
          disabled={loading}
          className="py-1.5 px-3 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 disabled:bg-gray-400 text-white transition-colors cursor-pointer"
        >
          {loading ? "Checking…" : panel ? "Run again" : "Retry"}
        </button>
      )}
    </div>
  );
}

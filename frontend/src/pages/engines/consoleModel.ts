/**
 * The model of the engine console (EngineConsole.tsx, consoleModel.ts): what the logs route answers, as the lines the page draws. The route is
 * GET /api/go-data/engines/<pkg>/logs?variant=&tail= (core_engine_logs.go); it answers {lines: [...]}, each line one line the
 * engine printed, `[stderr] ` in front of the ones that went to its error stream.
 */

export type EngineVariant = "gradio" | "shim";

export type ConsoleLine = { text: string; stderr: boolean };

const STDERR = "[stderr] ";

/** The lines to draw, with the stream marker taken off. */
export const consoleLines = (lines: readonly string[]): ConsoleLine[] =>
  lines.map((l) => (l.startsWith(STDERR) ? { text: l.slice(STDERR.length), stderr: true } : { text: l, stderr: false }));

/** The last `n` lines, for the banner that says an engine did not start. */
export const lastLines = (lines: readonly string[], n: number): string[] => lines.slice(Math.max(0, lines.length - n));

/** What the control API says for a process it does not know: the engine has not been started since the app did. */
export const isNeverStarted = (message: string): boolean => /extension not found|not found/i.test(message);

/** The sentence for an empty console. */
export const emptyConsoleText = (variant: EngineVariant): string =>
  `No output from the ${variant === "shim" ? "Gradio-free shim" : "Gradio engine"} yet: it has not been started since the app started.`;

export const logsPath = (base: string, variant: EngineVariant, tail: number): string =>
  `${base}/logs?variant=${variant}&tail=${tail}`;

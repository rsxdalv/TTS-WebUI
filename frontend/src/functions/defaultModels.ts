/**
 * The models an engine downloads by itself on first use, as the Go side lists them (GET /api/go-data/default-models,
 * from "default_models" in extensions.json), so that the user can download them beforehand.
 */

export type DefaultModel = {
  label?: string;
  repo: string;
  size: number;
  files: number;
  optional?: boolean;
  state: "downloaded" | "partial" | "missing";
  where: string;
};

export type DefaultEngine = {
  package_name: string;
  name: string;
  note?: string;
  models: DefaultModel[];
};

export const DEFAULT_MODELS_PATH = "/api/go-data/default-models";
export const DEFAULT_MODELS_DOWNLOAD_PATH = "/api/go-data/default-models/download";

/** The Model Downloader, opened at this engine. */
export const defaultModelsLink = (pkg: string) => `/tools/model-downloader?engine=${encodeURIComponent(pkg)}`;

/** What "Download" on an engine would still fetch: its models that are neither optional nor complete. */
export const pendingModels = (engine: DefaultEngine): DefaultModel[] =>
  engine.models.filter((m) => !m.optional && m.state !== "downloaded");

export const totalSize = (models: DefaultModel[]): number => models.reduce((n, m) => n + m.size, 0);

/**
 * The installed engines first-hand, the others apart. `focus` (the engine the page was opened for) counts as installed
 * so that it is in sight. Without the installed state (null) every engine is shown.
 */
export const splitEngines = (
  engines: DefaultEngine[],
  installed: Record<string, { installed: boolean }> | null,
  focus: string
): { shown: DefaultEngine[]; others: DefaultEngine[] } => {
  const isShown = (e: DefaultEngine) => !installed || e.package_name === focus || !!installed[e.package_name]?.installed;
  return { shown: engines.filter(isShown), others: engines.filter((e) => !isShown(e)) };
};

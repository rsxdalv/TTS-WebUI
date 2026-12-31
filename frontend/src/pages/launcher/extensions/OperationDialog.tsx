import { Button, kit } from "../../../components/kit";
import { cn } from "../../../lib/utils";
import { InstallProgress } from "../InstallDialog";
import { PYTHON_PLATFORM } from "./model";
import type { CacheKind } from "./types";
import type { ExtensionsStore } from "./useExtensions";

/** The window of a running (or just finished) operation: the GPU question an install may ask, then the progress. */
export function OperationDialog({ store }: { store: ExtensionsStore }) {
  const { ask, setAsk, busy, log, steps } = store;
  if (!ask && !busy && !log.length && !steps.length) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={ask ? "Choose the GPU" : "Install log"}>
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-3 overflow-auto rounded-xl border border-gray-300 bg-white p-4 shadow-xl dark:border-gray-700 dark:bg-gray-900">
        {ask ? (
          <div className="flex flex-col gap-2 text-sm">
            <strong>Which GPU is this for?</strong>
            <p className={kit.prose}>
              {ask.ext.package_name === PYTHON_PLATFORM
                ? "This installs uv and Python. Each engine then downloads torch for the GPU you choose."
                : `${ask.ext.name} runs on the uv platform, which is installed first: uv, Python and torch for the GPU you choose.`}{" "}
              Proposed: <strong>{ask.ask.proposed}</strong> ({ask.ask.reason}). Every engine on the same torch build shares its files; another build is a
              separate download.
            </p>
            <select className={kit.field} value={ask.pick} onChange={(e) => setAsk({ ...ask, pick: e.target.value })}>
              {ask.ask.choices.map((c) => (
                <option key={c.label} value={c.label}>
                  {c.label} (torch {c.row}, about {(c.approx_mb / 1000).toFixed(1)} GB)
                </option>
              ))}
            </select>
            {ask.ask.model_cache && (
              <fieldset className="flex flex-col gap-1">
                <legend className="font-medium">Where should model downloads go?</legend>
                <p className={kit.prose}>
                  Models are large. Hugging Face and Torch Hub keep them in your home folder, which is on C: for most Windows installs. You can change
                  this later under Settings, Model location.
                </p>
                {(
                  [
                    ["default", ask.ask.model_cache.already_set ? "Keep what is already set in .env" : `Default (${ask.ask.model_cache.default_dir})`],
                    ["self-contained", `Inside this install (${ask.ask.model_cache.self_contained_dir})`],
                    ["custom", "Another folder"],
                  ] as [CacheKind, string][]
                ).map(([kind, label]) => (
                  <label key={kind} className="flex items-center gap-2">
                    <input type="radio" name="model-cache" checked={ask.cache.kind === kind} onChange={() => setAsk({ ...ask, cache: { ...ask.cache, kind } })} />
                    <span>{label}</span>
                  </label>
                ))}
                {ask.cache.kind === "custom" && (
                  <input
                    className={cn(kit.field)}
                    placeholder="Absolute folder, e.g. D:\models"
                    aria-label="Model cache folder"
                    value={ask.cache.path}
                    onChange={(e) => setAsk({ ...ask, cache: { ...ask.cache, path: e.target.value } })}
                  />
                )}
              </fieldset>
            )}
            <div className="flex gap-2">
              <Button variant="primary" disabled={ask.cache.kind === "custom" && !ask.cache.path.trim()} onClick={() => store.run(ask.ext, "install", ask.pick, ask.cache)}>
                {ask.ext.package_name === PYTHON_PLATFORM ? "Install Python" : `Install uv and ${ask.ext.name}`}
              </Button>
              <Button
                onClick={() => {
                  setAsk(null);
                  store.closeLog();
                }}
              >
                Not now
              </Button>
            </div>
          </div>
        ) : (
          <InstallProgress steps={steps} log={log} busy={!!busy} onCancel={store.cancel} onClose={store.closeLog} />
        )}
      </div>
    </div>
  );
}

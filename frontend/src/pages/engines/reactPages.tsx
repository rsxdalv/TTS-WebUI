import { Link } from "react-router-dom";
import { Template } from "../../components/Template";
import { ProjectCard } from "../../components/ProjectCard";
import { useInstalledEngines } from "../../functions/engineState";
import { reactPageGroups } from "../../functions/reactPages";

const GROUPS = reactPageGroups();

/**
 * Tools > Engines > React page: the Python engines that have a page of their own in this app (the React pages of
 * the original UI), by model group. The card opens the React page; the link under it opens the engine's page.
 */
export default function ReactPageEngines() {
  const installed = useInstalledEngines();
  return (
    <Template title="React page engines">
      <div className="flex w-full max-w-6xl flex-col gap-6 p-2" data-testid="react-page-engines">
        <p className="text-sm text-muted-foreground">
          Python engines with a page of their own in this app. Open the page to use the model, or the engine page to start, stop and manage it.
        </p>
        {GROUPS.map((g) => (
          <section key={g.id} className="flex flex-col gap-3" aria-label={g.title}>
            <h2 className="text-lg font-semibold">{g.title}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {g.entries.map((e) => (
                <div key={e.href} className="flex flex-col gap-1">
                  <ProjectCard title={e.title} description={e.description} href={e.href} projectLink={e.projectLink} tags={e.tags} installed={installed && e.pkg in installed ? installed[e.pkg] : null} />
                  <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
                    <Link to={e.engineHref} className="underline">
                      Engine page
                    </Link>
                    {(e.pages ?? []).map((p) =>
                      p.external ? (
                        <a key={p.href} href={p.href} target="_blank" rel="noreferrer" className="underline">
                          {p.label} ↗
                        </a>
                      ) : (
                        <Link key={p.href} to={p.href} className="underline">
                          {p.label}
                        </Link>
                      )
                    )}
                    {e.disabled && (
                      <span className="rounded-full border px-2 py-0.5" title="Left out of the sidebar and the model lists; this page still works." data-testid="disabled-label">
                        disabled
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Template>
  );
}

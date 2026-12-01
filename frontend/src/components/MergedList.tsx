import React from "react";
import { Link } from "react-router-dom";
import { useGradioTabs } from "../functions/gradioTabs";
import { useInstalledEngines } from "../functions/engineState";
import { useAudioCppModels } from "../functions/audioCppModels";
import { useOnnxEngines } from "../functions/onnxEngines";
import { tagLabel } from "./menu/labels";
import {
  installedState,
  mergedGroups,
  splitInstalled,
  submenuOf,
  type MergedEntry,
  type MergedGroup,
} from "../functions/merged";

/**
 * The merged list: the models of the original UI and the engines of the catalog,
 * by group. A model that an engine runs is one line with a link per variant
 * ("Python · React page", "Python · Gradio tab", ...) and the
 * model's About page; an engine that no model page has opens its Gradio tab. Each
 * group shows what is installed and, behind "More…", the rest.
 *
 * `group` limits it to one group (the page of that group); without it, every
 * group, each a section with an id.
 */
export const MergedList = ({ group, headings = true }: { group?: string; headings?: boolean }) => {
  const tabs = useGradioTabs();
  const installed = useInstalledEngines();
  const audioCpp = useAudioCppModels();
  const onnx = useOnnxEngines();
  const all = React.useMemo(() => mergedGroups(tabs, audioCpp, onnx), [tabs, audioCpp, onnx]);
  const groups: MergedGroup[] = group ? all.filter((g) => g.id === group) : all;

  const row = (e: MergedEntry) => {
    const state = installedState(e, installed, audioCpp, onnx);
    return (
      <li key={e.href + e.title} className="flex flex-col gap-0.5 rounded-md border p-3">
        <div className="flex flex-wrap items-baseline gap-2">
          {submenuOf(e).length > 0 ? (
            <span className="font-medium">{e.title}</span>
          ) : (
            <Link to={e.href} className="font-medium underline-offset-2 hover:underline">
              {e.title}
            </Link>
          )}
          {state !== null && (
            <span className={`text-xs ${state ? "text-green-600" : "text-muted-foreground"}`}>
              {state ? "installed" : "not installed"}
            </span>
          )}
          {e.tags?.map((t) => (
            <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {tagLabel(t)}
            </span>
          ))}
          {submenuOf(e).length > 0 && (
            <span className="ml-auto flex flex-wrap gap-x-3 text-sm">
              {submenuOf(e).map((l) => (
                l.target ? (
                  <a key={l.href} href={l.href} target={l.target} rel="noreferrer" className="underline-offset-2 hover:underline">
                    {l.text}
                  </a>
                ) : (
                  <Link key={l.href} to={l.href} className="underline-offset-2 hover:underline">
                    {l.text}
                  </Link>
                )
              ))}
            </span>
          )}
        </div>
        {e.description && <span className="text-sm text-muted-foreground">{e.description}</span>}
      </li>
    );
  };

  return (
    <>
      {groups.map((g) => (
        <section key={g.id} id={g.id} className="flex flex-col gap-2">
          {headings && <h2 className="text-lg font-semibold">{g.title}</h2>}
          {(() => {
            const { here, more } = splitInstalled(g.entries, installed, audioCpp, onnx);
            return (
              <>
                <ul className="flex flex-col gap-2">{here.map(row)}</ul>
                {more.length > 0 && (
                  <details id={`${g.id}-more`} className="flex flex-col gap-2">
                    <summary className="cursor-pointer text-sm text-muted-foreground">
                      More… ({more.length} not installed)
                    </summary>
                    <ul className="mt-2 flex flex-col gap-2">{more.map(row)}</ul>
                  </details>
                )}
              </>
            );
          })()}
        </section>
      ))}
    </>
  );
};

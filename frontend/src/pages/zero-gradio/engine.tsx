import React from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { ENGINES, STAGES, stageHref } from "../../zero-gradio/registry";
import { useEngineDef } from "../../zero-gradio/useEngineDef";
import { useStageState } from "../../zero-gradio/stageState";
import { BackendAddresses, BackendStatus } from "../../zero-gradio/StageView";

/**
 * /zero-gradio/<engine>: the engine itself. It opens the engine and lands on the stage it starts on (the engine
 * page does that). /zero-gradio/<engine>?all=1 is the overview: the stages of one engine, which of them can be shown
 * right now, and the two backends.
 */
const ZeroGradioEnginePage = () => {
  const id = useParams().engine ?? "";
  const all = useSearchParams()[0].has("all");
  const { def, loading } = useEngineDef(id);
  const st = useStageState(def ?? Object.values(ENGINES)[0]);
  if (!def) {
    return (
      <Template title="Zero-Gradio">
        <div className="p-4">
          {loading ? "Looking for the engine…" : "No such engine."} <Link to="/zero-gradio" className="underline">Zero-Gradio</Link>
        </div>
      </Template>
    );
  }
  if (!all) return <Navigate replace to={`/tools/engine?pkg=${encodeURIComponent(def.pkg)}`} />;
  return (
    <Template title={`Zero-Gradio · ${def.title}`}>
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{def.title}</h1>
        <BackendStatus def={def} st={st} />
        <ul className="flex flex-col gap-2">
          {STAGES.map((s) => {
            const reason = st.why(s.id);
            return (
              <li key={s.id} className="flex flex-col rounded-md border p-3">
                <span>
                  <Link to={stageHref(def.id, s.id)} className="font-medium underline-offset-2 hover:underline">
                    {s.name}
                  </Link>
                  {s.id === st.defaultStage && (
                    <span className="ml-2 text-xs text-primary" data-testid="starts-here">
                      starts here
                    </span>
                  )}
                </span>
                <span className="text-sm text-muted-foreground">{s.blurb}</span>
                <span className={`text-xs ${reason ? "text-muted-foreground" : "text-green-600"}`}>
                  {reason ?? "ready"}
                </span>
              </li>
            );
          })}
        </ul>
        <BackendAddresses def={def} />
      </div>
    </Template>
  );
};

export default ZeroGradioEnginePage;

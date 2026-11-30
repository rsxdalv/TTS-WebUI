import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { ENGINES, STAGES, stageHref } from "../../zero-gradio/registry";
import { useEngineDef } from "../../zero-gradio/useEngineDef";
import { useStageState } from "../../zero-gradio/stageState";
import { BackendAddresses, BackendStatus } from "../../zero-gradio/StageView";
import { enginePageHref } from "../../functions/enginePath";

/**
 * /zero-gradio/<engine>: the stages of one engine, which of them can be shown right now, and the two backends. It
 * starts nothing by itself (a menu click must not load a model); the stage the engine starts on is offered with a
 * button, which says when it will start the engine.
 */
const ZeroGradioEnginePage = () => {
  const id = useParams().engine ?? "";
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
  const start = STAGES.find((s) => s.id === st.defaultStage);
  const startReason = start ? st.why(start.id) : undefined;
  return (
    <Template title={`Zero-Gradio · ${def.title}`}>
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{def.title}</h1>
        {start && (
          <div className="flex flex-wrap items-center gap-3" data-testid="offer">
            {/* a stage that can be shown opens as it is; otherwise the engine page starts the engine and lands on it */}
            <Link
              to={startReason ? enginePageHref(def.pkg) : stageHref(def.id, start.id)}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              {startReason ? `Start and open ${start.name}` : `Open ${start.name}`}
            </Link>
            <span className="text-sm text-muted-foreground">
              {start.name} is the stage {def.title} starts on.
              {startReason ? " This starts the engine, and it may load a large model." : ""}
            </span>
          </div>
        )}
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

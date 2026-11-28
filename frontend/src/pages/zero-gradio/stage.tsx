import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { FullscreenFrame } from "../../components/FullscreenFrame";
import { ENGINES, STAGES } from "../../zero-gradio/registry";
import { useStageState } from "../../zero-gradio/stageState";
import { BackendAddresses, BackendStatus, Custom, Rendered, StageLinks } from "../../zero-gradio/StageView";

/** /zero-gradio/<engine>/<stage>: one engine's tab drawn in one stage. */
const ZeroGradioStagePage = () => {
  const { engine: engineId = "", stage: stageId = "" } = useParams();
  const def = ENGINES[engineId];
  const stage = STAGES.find((s) => s.id === stageId);
  const st = useStageState(def ?? Object.values(ENGINES)[0]);

  if (!def || !stage) {
    return (
      <Template title="Zero-Gradio">
        <div className="p-4">
          No such page. <Link to="/zero-gradio" className="underline">Zero-Gradio</Link>
        </div>
      </Template>
    );
  }
  const reason = st.why(stage.id);

  return (
    <Template title={`Zero-Gradio · ${def.title} · ${stage.name}`}>
      <div className="flex w-full max-w-6xl flex-col gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <Link to={`/zero-gradio/${def.id}`} className="text-lg font-semibold underline-offset-2 hover:underline">
            {def.title}
          </Link>
          <StageLinks def={def} st={st} current={stage.id} />
          <BackendStatus def={def} st={st} />
          <Link to="/tools/engines" className="text-xs underline">
            Start or stop engines
          </Link>
        </div>
        <p className="text-sm text-muted-foreground">
          {stage.letter} · {stage.name}: {stage.blurb}.
          {stage.id === "custom" && !reason ? ` It calls the ${st.shim.kind === "up" ? "shim" : "Gradio engine"}.` : ""}
        </p>
        {reason && (
          <div className="rounded-md border p-3 text-sm" data-testid="stage-reason">
            {reason} Start the engine on the Engines page, or pick another stage.
          </div>
        )}
        {!reason && stage.id === "classic" && (
          <FullscreenFrame title={`${def.title} (Gradio)`} src={st.gradioBase + "/"} padded />
        )}
        {!reason && stage.id === "mirror" && <Rendered key={st.gradioBase} base={st.gradioBase} />}
        {!reason && stage.id === "lite" && <Rendered key={st.shimBase} base={st.shimBase} />}
        {!reason && stage.id === "custom" && (
          <div className="max-w-xl">
            <Custom def={def} base={st.customBase} />
          </div>
        )}
        <BackendAddresses def={def} />
      </div>
    </Template>
  );
};

export default ZeroGradioStagePage;

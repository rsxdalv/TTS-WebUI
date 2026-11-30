import { Link, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { FullscreenFrame } from "../../components/FullscreenFrame";
import { enginePageHref, enginePkgOfSlug } from "../../functions/enginePath";
import { ENGINES, STAGES, stageTitle, type StageId } from "../../zero-gradio/registry";
import { useEngineDef } from "../../zero-gradio/useEngineDef";
import { useStageState } from "../../zero-gradio/stageState";
import { Custom, Rendered } from "../../zero-gradio/StageView";
import { StageDock } from "../../zero-gradio/StageDock";

/**
 * One page of a Python engine: /python/<name>/gradio is the Gradio tab (stage Classic), /python/<name>/<stage> is
 * its tab drawn by this app (mirror, lite, custom). Opening one starts nothing: a page that cannot be shown says why
 * and links to the engine's Manage page (/python/<name>), where it is started.
 */
const EngineStagePage = ({ stage: fixed }: { stage?: StageId }) => {
  const { slug, stage: param } = useParams();
  const pkg = enginePkgOfSlug(slug);
  const { def, loading } = useEngineDef(pkg);
  // /python/<name>/classic is not an address: the Classic stage is the Gradio tab
  const stage = STAGES.find((s) => s.id === (fixed ?? (param !== "classic" ? param : undefined)));
  const st = useStageState(def ?? Object.values(ENGINES)[0]);

  if (!def || !stage) {
    return (
      <Template title="Python engine">
        <div className="p-4">
          {loading ? "Looking for the engine…" : "No such page."}{" "}
          <Link to={def ? enginePageHref(def.pkg) : "/python"} className="underline">
            {def ? def.title : "Python engines"}
          </Link>
        </div>
      </Template>
    );
  }
  const reason = st.why(stage.id);

  return (
    <Template title={`${def.title} · ${stageTitle(stage)}`}>
      <div className="flex w-full max-w-6xl flex-col gap-3">
        {reason && (
          <div className="rounded-md border p-3 text-sm" data-testid="stage-reason">
            {reason} Start the engine on its{" "}
            <Link to={enginePageHref(def.pkg)} className="underline">
              Manage page
            </Link>
            , or pick another page.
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
      </div>
      <StageDock def={def} stage={stage} st={st} />
    </Template>
  );
};

export default EngineStagePage;

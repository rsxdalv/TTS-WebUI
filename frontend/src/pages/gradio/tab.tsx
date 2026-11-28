import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { GradioFrame } from "../../components/GradioFrame";
import EnginePage from "../engines/engine";
import { useGradioTabs } from "../../functions/gradioTabs";

/**
 * One tab of the Gradio UI, /gradio/<group> or /gradio/<group>/<tab> (the
 * links of the Gradio menu). A tab whose extension runs in its own venv
 * (Kokoro, Chatterbox, ...) shows that extension's page directly, installed or
 * not, without Gradio; any other tab (they run inside the Gradio app itself)
 * is the Gradio UI opened on it.
 */
const GradioTabPage = () => {
  const { group: groupSlug = "", tab: tabSlugParam } = useParams();
  const tabs = useGradioTabs();

  const group = tabs?.find((g) => g.slug === groupSlug);
  const tab = tabSlugParam ? group?.children.find((t) => t.slug === tabSlugParam) : undefined;
  const label = tab?.label ?? group?.label ?? "";
  const known = !!tabs && !!group && (!tabSlugParam || !!tab);

  if (!tabs) {
    return (
      <Template title="Gradio (legacy)">
        <div className="p-4">Looking for the tabs…</div>
      </Template>
    );
  }
  if (!known) {
    return (
      <Template title="Gradio (legacy)">
        <div className="p-4">
          There is no such tab in the Gradio UI. <Link className="underline" to="/gradio">Open Gradio</Link>
        </div>
      </Template>
    );
  }
  if (tab?.pkg) return <EnginePage pkg={tab.pkg} name={tab.label} />;
  return <GradioFrame title={`${label} (Gradio)`} tab={tab ? `${group!.label}/${tab.label}` : group!.label} />;
};

export default GradioTabPage;

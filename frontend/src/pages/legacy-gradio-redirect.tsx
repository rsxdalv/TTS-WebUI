import React from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Template } from "../components/Template";
import { useGradioTabs } from "../functions/gradioTabs";
import { enginePageHref } from "../functions/enginePath";

/**
 * The old addresses of the Gradio UI: /gradio, /gradio/<group>, /gradio/<group>/<tab>
 * and /gradio/kokoro. The Gradio host with its frame is gone; a tab that is an
 * extension in its own venv is its engine page (which still shows the engine's own
 * Gradio page), and anything else is the home page.
 */
const LegacyGradioRedirect = () => {
  const { group = "", tab: tabSlug } = useParams();
  const tabs = useGradioTabs(group !== "");
  if (group === "") return <Navigate to="/" replace />;
  if (group === "kokoro") return <Navigate to={enginePageHref("tts_webui_extension.kokoro")} replace />;
  if (!tabs) {
    return (
      <Template title="Gradio">
        <div className="p-4">
          Looking for the tab… <Link className="underline" to="/">Home</Link>
        </div>
      </Template>
    );
  }
  const found = tabs
    .find((g) => g.slug === group)
    ?.children.find((t) => t.slug === tabSlug);
  return found?.pkg ? (
    <Navigate to={enginePageHref(found.pkg)} replace />
  ) : (
    <Navigate to="/" replace />
  );
};

export default LegacyGradioRedirect;

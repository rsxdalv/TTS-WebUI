import React from "react";
import { useLocation } from "react-router-dom";
import { Template } from "../../components/Template";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { usePrivileges } from "../../functions/privileges";
import { ExtensionsView } from "../launcher/ExtensionsView";
import AddOnsSections, { ADD_ONS_ID } from "./AddOnsSections";

/**
 * /tools/installed: the one place to install, update, uninstall, enable and disable extensions (interface extensions,
 * decorators, ONNX and audio.cpp models), by what they run on (Python, ONNX, audio.cpp; the top rows of each, the rest
 * behind Show more; the ONNX group also has the models installed from the ONNX searcher), and under them Add-ons
 * (add-on modules and extension pages: AddOnsSections). The platforms the
 * extensions run on are on /tools/platforms. It is the launcher's Extensions view on
 * the control port (the launcher's /api/ext/*, behind its token cookie); the normal port refuses all of it (see
 * react_ui_backend/privileged.go) and the notice sends you to the control port. With that block off, the normal port
 * still has no /api/ext/*: the view then lists only the ONNX searcher's models and links to the control port.
 *
 * It replaces two pages that did the same: the Extension Installer's list and Extension Lists (/tools/extensions), which
 * ran a narrower install and uninstall of the same catalog without updates, requirements, GPU choice or audio.cpp builds.
 */
const InstalledPage = () => {
  const privileges = usePrivileges();
  const { hash } = useLocation();
  // /tools/installed#add-ons (where /tools/add-ons goes) opens the page at the Add-ons part, once it is drawn.
  React.useEffect(() => {
    if (hash !== `#${ADD_ONS_ID}`) return;
    const t = window.setTimeout(() => document.getElementById(ADD_ONS_ID)?.scrollIntoView({ block: "start" }), 300);
    return () => window.clearTimeout(t);
  }, [hash]);
  return (
    <Template title="Installed">
      <div className="flex w-full max-w-4xl flex-col gap-3">
        <PrivilegeNotice privileges={privileges} what="Installing and removing extensions" />
        {privileges?.allowed && <ExtensionsView />}
        <AddOnsSections />
      </div>
    </Template>
  );
};

export default InstalledPage;

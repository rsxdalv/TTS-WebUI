import React from "react";
import { Template } from "../../components/Template";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { usePrivileges } from "../../functions/privileges";
import { ExtensionsView } from "../launcher/ExtensionsView";

/**
 * /tools/installed: the one place to install, update, uninstall, enable and disable extensions (interface extensions,
 * decorators, ONNX and audio.cpp models). The platforms they run on are on /tools/platforms. It is the launcher's Extensions view on
 * the control port (the launcher's /api/ext/*, behind its token cookie); the normal port refuses all of it (see
 * react_ui_backend/privileged.go) and the notice sends you to the control port.
 *
 * It replaces two pages that did the same: the Extension Installer's list and Extension Lists (/tools/extensions), which
 * ran a narrower install and uninstall of the same catalog without updates, requirements, GPU choice or audio.cpp builds.
 */
const InstalledPage = () => {
  const privileges = usePrivileges();
  return (
    <Template title="Installed">
      <div className="flex w-full max-w-4xl flex-col gap-3">
        <PrivilegeNotice privileges={privileges} what="Installing and removing extensions" />
        {privileges?.allowed && <ExtensionsView />}
      </div>
    </Template>
  );
};

export default InstalledPage;

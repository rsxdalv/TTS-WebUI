import React from "react";
import { Template } from "../../components/Template";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { usePrivileges } from "../../functions/privileges";
import { ExtensionsView } from "../launcher/ExtensionsView";
import { ExtPagesManager } from "../../ext-pages/ExtPagesManager";

/**
 * Install, update and uninstall engines and extensions: the launcher's Extensions
 * page (it was on port 7700, in a frame here for a while), now a page of this app
 * on the control port. Its calls are the launcher's /api/ext/*, behind the
 * launcher's token cookie; the normal port refuses all of it (see
 * react_ui_backend/privileged.go) and sends you to the control port.
 */
const ExtensionInstallerPage = () => {
  const privileges = usePrivileges();
  return (
    <Template title="Extension Installer">
      <div className="flex w-full max-w-4xl flex-col gap-3">
        <PrivilegeNotice privileges={privileges} what="Installing and removing extensions" />
        {privileges?.allowed && <ExtensionsView />}
        {privileges?.allowed && <ExtPagesManager />}
      </div>
    </Template>
  );
};

export default ExtensionInstallerPage;

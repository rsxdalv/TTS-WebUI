import React from "react";
import { usePrivileges } from "../../functions/privileges";
import { LauncherApp } from "../../pages/launcher/LauncherApp";
import { NoticeBell } from "../../pages/launcher/NoticeBell";
import { PrivilegeNotice } from "../PrivilegeNotice";

/**
 * Setup and launch: the install steps, starting and stopping the app, updates and restart. The same content as
 * the /launcher page (which stays for the control port and for links to it), here as a Settings section.
 */
export const LauncherSettings = () => {
  const privileges = usePrivileges();
  return (
    <div className="flex w-full max-w-2xl flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Launcher</h2>
        <NoticeBell />
      </div>
      <PrivilegeNotice privileges={privileges} what="Setup, launching and updating" />
      {privileges?.allowed && <LauncherApp />}
    </div>
  );
};

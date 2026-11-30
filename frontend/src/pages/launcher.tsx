import React from "react";
import { Template } from "../components/Template";
import { PrivilegeNotice } from "../components/PrivilegeNotice";
import { usePrivileges } from "../functions/privileges";
import { LauncherApp } from "./launcher/LauncherApp";
import { NoticeBell } from "./launcher/NoticeBell";

/**
 * Setup and launch: the install steps, starting and stopping the app, updates and
 * restart. This was the launcher's own page on port 7700; the launcher now listens
 * on the control port only, so this page is for that port (the normal port sends
 * you there).
 */
const LauncherPage = () => {
  const privileges = usePrivileges();
  return (
    <Template title="Launcher">
      <div className="flex w-full max-w-2xl flex-col gap-3">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">Launcher</h1>
          <NoticeBell />
        </div>
        <PrivilegeNotice privileges={privileges} what="Setup, launching and updating" />
        {privileges?.allowed && <LauncherApp />}
      </div>
    </Template>
  );
};

export default LauncherPage;

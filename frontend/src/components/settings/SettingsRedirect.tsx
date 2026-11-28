import { useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { openSettings, sectionOfPath } from "./SettingsDialog";

/**
 * /settings and /settings/<section>: there is no settings page, only the
 * window. Old links and redirects land here, the window is asked to open on
 * that section, and the page behind it is the home page.
 */
export const SettingsRedirect = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    openSettings(sectionOfPath(pathname));
  }, [pathname]);
  return <Navigate to="/" replace />;
};

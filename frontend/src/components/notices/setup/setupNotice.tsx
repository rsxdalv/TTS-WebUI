import { holdNotices, registerNotice } from "../registry";
import { isDefaultSettings, type Settings } from "../../settings/serverSettingsModel";
import { SetupSplash } from "./SetupSplash";

/**
 * The first-start splash. It is registered only when the server settings are
 * still the ones the app ships with: an install somebody has configured does
 * not get it (they have been to Settings already). It is registered after the
 * answer is in, so nothing flashes; if the settings cannot be read it is not
 * shown at all. Whether it has been seen is the host's business (config.json
 * `notices`, id `setup.security`).
 */
export const SETUP_NOTICE_ID = "setup.security";

const register = () =>
  registerNotice({
    id: SETUP_NOTICE_ID,
    kind: "setup",
    priority: 100,
    title: "Welcome: the app starts closed",
    description: "Secure by default. Here is what that means and what you can change.",
    render: (actions) => <SetupSplash actions={actions} />,
  });

if (typeof window !== "undefined") {
  // holdNotices: the changelog yields to this notice on a first start, so it waits for the answer.
  holdNotices(
    fetch("/api/go-data/server-settings")
      .then((r) => (r.ok ? (r.json() as Promise<Settings>) : null))
      .then((s) => {
        if (s && isDefaultSettings(s)) register();
      })
      .catch(() => undefined),
  );
}

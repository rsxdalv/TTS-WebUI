import React from "react";
import { getLauncherInfo, launcherUrl } from "../functions/launcher";

/**
 * "The Extensions page of the launcher", as a link to the launcher this page
 * was started by (its port comes from the Go core, not from a guess). Plain
 * text until the port is known.
 */
export const LauncherExtensionsLink = ({
  text = "Extensions page of the launcher",
  hash = "extensions",
}: {
  text?: string;
  /** The launcher section to open; empty for its front page. */
  hash?: string;
}) => {
  const [url, setUrl] = React.useState("");
  React.useEffect(() => {
    getLauncherInfo()
      .then((h) => setUrl(launcherUrl(h, hash === "" ? "setup" : "extensions")))
      .catch(() => undefined);
  }, []);
  return url ? (
    <a className="underline" href={url}>
      {text}
    </a>
  ) : (
    <>{text}</>
  );
};

import React from "react";
import { goGetJson } from "../../functions/goData";

type AppVersion = { label: string; detail: string };

/** Asked once per page load: every page mounts its own sidebar. A failure is asked again by the next one. */
let known: AppVersion | null = null;
let pending: Promise<AppVersion> | null = null;
const askOnce = (): Promise<AppVersion> => {
  if (!pending) {
    pending = goGetJson<AppVersion>("/api/go-data/version").then((v) => (known = v));
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
};

/** The app's version, small and gray beside the title. Draws nothing until it has one. */
export const VersionTag = () => {
  const [version, setVersion] = React.useState(known);
  React.useEffect(() => {
    let live = true;
    askOnce()
      .then((v) => live && setVersion(v))
      .catch(() => undefined); // an older Go server has no such route
    return () => {
      live = false;
    };
  }, []);
  if (!version?.label) return null;
  return (
    <span title={version.detail} className="shrink-0 whitespace-nowrap text-xs font-normal text-gray-400 dark:text-gray-500">
      {version.label}
    </span>
  );
};

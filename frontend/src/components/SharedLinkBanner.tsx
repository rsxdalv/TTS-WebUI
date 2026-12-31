import React from "react";
import { usePrivileges } from "../functions/privileges";

/** Tells someone who came through a share link that they are on one. Nothing for anyone else. */
export const SharedLinkBanner = () => {
  if (!usePrivileges()?.visitor) return null;
  return (
    <p role="status" className="w-full rounded-md border bg-muted px-3 py-2 text-center text-sm">
      You are on a shared link: this app runs on someone else's computer, and what you make here is saved there.
    </p>
  );
};

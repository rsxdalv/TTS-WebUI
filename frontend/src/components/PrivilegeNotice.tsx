import React from "react";
import { controlUrl, type Privileges } from "../functions/privileges";

/**
 * Says why a page cannot act on this port and where it can: the control port.
 * Nothing while privileged actions work here.
 */
export const PrivilegeNotice = ({ privileges, what }: { privileges: Privileges | null; what: string }) => {
  if (!privileges || privileges.allowed) return null;
  const url = controlUrl(privileges);
  return (
    <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      {privileges.visitor ? (
        <>{what} is not available through a share link.</>
      ) : privileges.mode === "blocked" ? (
        <>
          {what} is off on this port. It is done on the control port
          {url && (
            <>
              :{" "}
              <a className="underline" href={url}>
                open this page there
              </a>
              {" "}(<code>{new URL(url).host}</code>)
            </>
          )}
          . The control port&apos;s Settings &gt; Server settings can turn this off.
        </>
      ) : (
        <>{what} is only available from this computer, not over the network.</>
      )}
    </p>
  );
};

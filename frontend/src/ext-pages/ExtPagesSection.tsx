import React from "react";
import { Notice, Section } from "../components/kit";
import { PrivilegeNotice } from "../components/PrivilegeNotice";
import { usePrivileges, whyNot } from "../functions/privileges";
import { useExtPages } from "./ExtPage";
import { ExtPagesManager } from "./ExtPagesManager";
import { listProblem } from "./load";

/**
 * The extension pages part of Add-ons (on the Installed page): the pages extensions brought, what each is allowed to do,
 * and installing or removing one. The same on every port; the control port does not run pages, and a port that may not
 * install has those buttons disabled.
 */
export function ExtPagesSection() {
  const result = useExtPages();
  const privileges = usePrivileges();
  const [count, setCount] = React.useState<number | undefined>(undefined);
  const notRunHere = result?.state === "blocked";
  return (
    <Section
      title="Extension pages"
      count={count}
      description="Pages that extensions bring. The app checks and draws each one, any code of its own runs in a sandbox with no network, and it can only do what was approved when it was installed."
      data-testid="ext-pages-section"
    >
      <PrivilegeNotice privileges={privileges} what="Installing and removing extension pages" />
      {notRunHere ? (
        <Notice data-testid="ext-pages-unavailable">
          This is the control port: it installs and removes pages and does not run them, because their code would sit next to
          the installer. Open the app on its normal port to use them.
        </Notice>
      ) : result?.state === "unreadable" ? (
        <Notice tone="danger" data-testid="ext-pages-unavailable">
          {listProblem(result)}
        </Notice>
      ) : null}
      <ExtPagesManager records={result?.pages ?? null} lockedWhy={whyNot(privileges, "Installing and removing extension pages")} notRunHere={notRunHere} onCount={setCount} />
    </Section>
  );
}

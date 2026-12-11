// SystemChecks: the pre-flight checks as a panel of the Platforms page. They
// matter when something is installed or built, not when the launcher starts, so
// the panel is one line while everything passes and opens by itself when not.
import { PreflightView } from "./PreflightView";
import { Button, Section, kit } from "../../components/kit";
import { cn } from "../../lib/utils";

// What the filter box of the page matches here.
const WORDS =
  "system checks pre-flight preflight spaces path system32 exfat long paths conda msvc gcc c++ build tools compiler";

/** `readOnly`: this port cannot run the checks (the launcher does), so the panel is there with its button disabled. */
export function SystemChecks({ filter = "", readOnly = false }: { filter?: string; readOnly?: boolean }) {
  const q = filter.trim().toLowerCase();
  // Hidden, not unmounted: the checks run once, not each time the filter changes.
  return (
    <div hidden={!!q && !WORDS.includes(q)}>
      {readOnly ? (
        <Section
          title="System checks"
          actions={
            <Button disabled title="Done on the control port">
              Run checks
            </Button>
          }
        >
          <p className={cn("text-sm", kit.muted)}>Things on this machine that can make an install or a build fail. They run on the control port.</p>
        </Section>
      ) : (
        <PreflightView variant="panel" />
      )}
    </div>
  );
}

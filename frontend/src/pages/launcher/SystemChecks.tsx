// SystemChecks: the pre-flight checks as a panel of the Extensions page. They
// matter when something is installed or built, not when the launcher starts, so
// the panel is one line while everything passes and opens by itself when not.
import { PreflightView } from "./PreflightView";

// What the filter box of the Extensions page matches here.
const WORDS =
  "system checks pre-flight preflight spaces path system32 exfat long paths conda msvc gcc c++ build tools compiler";

export function SystemChecks({ filter = "" }: { filter?: string }) {
  const q = filter.trim().toLowerCase();
  // Hidden, not unmounted: the checks run once, not each time the filter changes.
  return (
    <div hidden={!!q && !WORDS.includes(q)}>
      <PreflightView variant="panel" />
    </div>
  );
}

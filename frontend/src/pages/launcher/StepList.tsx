// StepList: a new install has no waterfall. The app is launched right away; the
// update, when there is something to say about it, is in the bell (UpdateInbox) and
// the system checks live on the Extensions page.
import type { StepStatus } from "./LauncherApp";
import { LaunchStep } from "./LaunchStep";

interface StepListProps {
  statuses: StepStatus[];
  onRefresh: () => void;
}

export function StepList(_: StepListProps) {
  return (
    <div className="flex flex-col gap-4">
      <LaunchStep />
    </div>
  );
}

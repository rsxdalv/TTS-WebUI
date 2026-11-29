// UpdateInbox: puts the launcher's update (an update waiting, one that could not be
// checked, one that is running, and the Restart that follows it) into the bell
// instead of a card on the Setup page. It draws nothing itself. An install on the
// old env that is only half set up keeps the update in its list of steps.
import { useEffect } from "react";
import type { StepStatus } from "./CoreApp";
import { removeItem, setItem } from "./inbox";
import { RestartCard } from "./RestartCard";
import { StepItem } from "./StepItem";
import { hasLegacyPending } from "./StepList";

export function UpdateInbox({
  statuses,
  onRefresh,
}: {
  statuses: StepStatus[] | null;
  onRefresh: () => void;
}) {
  useEffect(() => {
    const upd = statuses?.find((s) => s.step === "update");
    if (!statuses || !upd || hasLegacyPending(statuses)) {
      removeItem("update");
      return;
    }
    const done = upd.done && !upd.running;
    if (upd.restart && !upd.running) {
      setItem({ key: "update", rev: "restart", tone: "info", title: "Update installed", bare: true, body: <RestartCard /> });
    } else if (!done || upd.detail) {
      setItem({
        key: "update",
        rev: `${done}|${upd.detail ?? ""}`,
        tone: "info",
        title: done ? "Update" : "Update available",
        bare: true,
        body: (
          <StepItem
            step="update"
            title={done ? "Update" : "Update available"}
            description=""
            runLabel="Update"
            state={done ? "done" : "active"}
            hasStream
            running={upd.running}
            detail={upd.detail}
            onComplete={onRefresh}
          />
        ),
      });
    } else {
      removeItem("update");
    }
  }, [statuses, onRefresh]);
  return null;
}

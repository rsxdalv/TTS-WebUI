// The launcher's setup page (install steps, launching the app, updates): what
// core/ui/src/core-app/CoreApp.tsx showed on :7700 as "Setup", now a page of this
// app on the control port. It calls only /api/steps/* and /api/app/*.
import { useCallback, useEffect, useState } from "react";
import { StepList } from "./StepList";
import { client } from "./client";
import { UpdateInbox } from "./UpdateInbox";

export interface StepStatus {
  step: string;
  done: boolean;
  running?: boolean;
  detail?: string;
  restart?: boolean; // an update changed what the running launcher uses: offer a Restart
  checking?: boolean; // the answer is still being worked out (the update check asks the network)
}

export function LauncherApp() {
  const [statuses, setStatuses] = useState<StepStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const r = await client("/api/steps/status");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const list: StepStatus[] = await r.json();
      setStatuses(list);
      setError(null);
      // The update check runs in the background: ask again until it has answered.
      if (list.some((s) => s.checking)) {
        window.setTimeout(() => void fetchStatus(), 1500);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <UpdateInbox statuses={statuses} onRefresh={fetchStatus} />
      {error && (
        <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          Cannot reach the launcher: {error}.
        </div>
      )}
      {statuses === null && !error && (
        <p className="text-sm text-gray-500 dark:text-gray-400">Detecting installation state…</p>
      )}
      {statuses !== null && <StepList statuses={statuses} onRefresh={fetchStatus} />}
    </div>
  );
}

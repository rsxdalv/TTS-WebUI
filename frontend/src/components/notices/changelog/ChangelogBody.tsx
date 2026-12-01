import React from "react";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import type { ChangelogEntry } from "./entries";
import { groupItems, KIND_LABEL } from "./changelogLogic";

const KIND_CLASS = {
  security: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100",
  new: "border-transparent bg-primary text-primary-foreground",
  changed: "border-transparent bg-secondary text-secondary-foreground",
  fixed: "text-foreground",
} as const;

const Items = ({ entry }: { entry: ChangelogEntry }) => (
  <div className="flex flex-col gap-3">
    {groupItems(entry.items).map((g) => (
      <section key={g.kind} className="flex flex-col gap-1.5">
        <div>
          <Badge variant="outline" className={KIND_CLASS[g.kind]}>
            {KIND_LABEL[g.kind]}
          </Badge>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {g.items.map((i) => (
            <li key={i.text}>{i.text}</li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);

/**
 * The changelog of one version: its items grouped by kind (Security first, never
 * folded away) and, only when there are any, older entries under a fold.
 */
export const ChangelogBody = ({
  entry,
  older,
  onClose,
}: {
  entry: ChangelogEntry;
  older: ChangelogEntry[];
  onClose: () => void;
}) => {
  const [showOlder, setShowOlder] = React.useState(false);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        Version {entry.version} · {entry.date}
      </p>
      <Items entry={entry} />
      {older.length > 0 && (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            className="self-start text-sm text-muted-foreground underline"
            aria-expanded={showOlder}
            onClick={() => setShowOlder(!showOlder)}
          >
            {showOlder ? "Hide older changes" : "Older changes"}
          </button>
          {showOlder &&
            older.map((e) => (
              <div key={e.version} className="flex flex-col gap-2 border-t pt-3">
                <h3 className="text-sm font-medium">
                  {e.version} · {e.title}
                </h3>
                <Items entry={e} />
              </div>
            ))}
        </div>
      )}
      <div className="flex justify-end">
        <Button onClick={onClose}>Got it</Button>
      </div>
    </div>
  );
};

import React from "react";
import { cn } from "../../lib/utils";
import type { Route } from "../Header";

/**
 * Menu labels are the catalog names as they are ("Bark"). What the catalog says
 * about an entry besides its name is in its `tags` ("unstable", "early-access",
 * "planned", and where it runs: "mac", "onnx", "no-python"): a tag shows as a small badge after the name, and a planned entry
 * is greyed and moved to the end.
 */
const TAG_LABELS: Record<string, string> = {
  unstable: "Unstable",
  "early-access": "Early Access",
  planned: "Not available yet",
  // Where it runs, not how finished it is.
  mac: "Mac",
  onnx: "ONNX",
  audiocpp: "audio.cpp",
  "no-python": "No Python",
  uv: "uv",
};

/** The text of a tag's badge; a tag the labels do not know is shown as it is. */
export const tagLabel = (t: string): string => TAG_LABELS[t] ?? t;

export const isSoon = (r: Route): boolean => !!r.tags?.includes("planned");

/** Available entries first, the planned ones after them. */
export const splitSoon = (routes: Route[]): { ready: Route[]; soon: Route[] } => ({
  ready: routes.filter((r) => !isSoon(r)),
  soon: routes.filter(isSoon),
});

export const orderSoon = (routes: Route[]): Route[] => {
  const { ready, soon } = splitSoon(routes);
  return [...ready, ...soon];
};

export const MenuLabel = ({ text, tags }: { text: Route["text"]; tags?: string[] }) => {
  const soon = !!tags?.includes("planned");
  const shown = (tags ?? []).filter((t) => t !== "planned" && TAG_LABELS[t]);
  return (
    <span
      className={cn(soon && "text-gray-400 dark:text-gray-500")}
      title={soon ? TAG_LABELS.planned : undefined}
    >
      {text}
      {shown.map((t) => (
        <span
          key={t}
          className="ml-1.5 rounded-sm border px-1 align-middle text-[10px] leading-4 text-gray-500 dark:text-gray-400"
        >
          {TAG_LABELS[t]}
        </span>
      ))}
    </span>
  );
};

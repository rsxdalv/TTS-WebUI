import React from "react";
import { MODEL_GROUPS, matchesModel, type ModelGroupId } from "../data/models";
import { useInstalledEngines } from "../functions/engineState";
import { ProjectCard } from "./ProjectCard";

/** The models of one group as a grid of cards; with a query, only the ones that match (nothing at all when none do). */
export const ModelGroup = ({ id, query = "" }: { id: ModelGroupId; query?: string }) => {
  const installed = useInstalledEngines();
  const group = MODEL_GROUPS.find((g) => g.id === id)!;
  const models = group.models.filter((m) => matchesModel(m, query));
  if (!models.length) return null;
  return (
    <section className="w-full">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold">{group.title}</h2>
        <span className="text-sm text-muted-foreground">
          {models.length} {models.length === 1 ? "model" : "models"}
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {models.map((m) => (
          <ProjectCard
            key={m.href + m.title}
            {...m}
            installed={m.pkg && installed && m.pkg in installed ? installed[m.pkg] : null}
          />
        ))}
      </div>
    </section>
  );
};

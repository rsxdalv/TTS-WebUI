import { MODEL_GROUPS, type Model, type ModelGroupData } from "../data/models";
import { enginePageHref } from "./enginePath";

/**
 * The Python engines that have a React page of their own: the models of the original UI (data/models.ts) whose page is
 * this app's, not the engine's own page (Whisper, Kimi and MiMo open on the engine page, so they have no React page).
 * Tools > Engines > React page lists them; each also links to its engine page.
 */
export type ReactPageEntry = Model & {
  /** The package that runs the model. */
  pkg: string;
  /** The engine's own page, where it is started, stopped and managed. */
  engineHref: string;
};

export type ReactPageGroup = { id: string; title: string; entries: ReactPageEntry[] };

const hasReactPage = (m: Model): m is Model & { pkg: string } => !!m.pkg && m.href !== enginePageHref(m.pkg);

/** The models with a React page, by model group; a group with none is left out. */
export const reactPageGroups = (groups: ModelGroupData[] = MODEL_GROUPS): ReactPageGroup[] =>
  groups
    .map((g) => ({ id: g.id, title: g.title, entries: g.models.filter(hasReactPage).map((m) => ({ ...m, engineHref: enginePageHref(m.pkg) })) }))
    .filter((g) => g.entries.length > 0);

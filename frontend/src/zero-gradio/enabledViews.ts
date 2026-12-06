import useLocalStorage from "../hooks/useLocalStorage";
import { STAGES, type StageId, type UIViews } from "./registry";

/**
 * The supported views an extension does not prefer are out of the choice by default; the user turns them on in the engine's
 * Settings. That is a choice about this browser's page, not something the core needs, so it is kept here (one list per package).
 */
// One array for every render: useLocalStorage reads storage again whenever its default changes identity, so a new `[]` each time is a render loop.
const NONE: string[] = [];
export const useEnabledViews = (pkg: string) => useLocalStorage<string[]>(`engine-views.${pkg}`, NONE);

/** The views the user may turn on: supported by the extension, and not preferred. Only an extension that declared its views has any. */
export const extraViews = (views: UIViews | undefined): StageId[] =>
  !views?.declared ? [] : STAGES.map((s) => s.id).filter((id) => views.supported.includes(id) && !views.preferred.includes(id));

/**
 * Is the view in the choice? An extension that declared its views shows the preferred ones and the ones the user turned on;
 * one that did not (or an older core) shows every view, as before.
 */
export const isVisible = (views: UIViews | undefined, enabled: readonly string[], id: StageId): boolean =>
  !views?.declared || views.preferred.includes(id) || (enabled.includes(id) && views.supported.includes(id));

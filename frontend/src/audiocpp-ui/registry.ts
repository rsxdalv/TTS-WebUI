/** The family studios: every families/<family>.tsx, loaded when it is opened. */
import type { FamilyUi } from "./types";

const files = import.meta.glob<{ default: FamilyUi }>("./families/*.tsx");

const familyOf = (path: string) => path.slice("./families/".length, -".tsx".length);

export const familiesWithUi: string[] = Object.keys(files).map(familyOf).sort();

export const hasFamilyUi = (family: string | undefined): family is string =>
  !!family && familiesWithUi.includes(family);

export const loadFamilyUi = async (family: string): Promise<FamilyUi | null> => {
  const load = files[`./families/${family}.tsx`];
  return load ? (await load()).default : null;
};

export const familyHref = (family: string, model?: string) =>
  `/audiocpp-ui/${encodeURIComponent(family)}${model ? `?model=${encodeURIComponent(model)}` : ""}`;

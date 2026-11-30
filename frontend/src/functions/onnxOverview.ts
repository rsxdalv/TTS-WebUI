import type { OnnxEngine } from "./onnxEngines";

/** One family of the overview (Kitten, Piper, ...): its models by language. */
export type OnnxFamilyGroup = {
  family: string;
  /** "Kitten", "Piper"; a model with no family is under "Other". */
  title: string;
  languages: { language: string; engines: OnnxEngine[] }[];
  installed: number;
  total: number;
};

const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

/**
 * The listing of /onnx: the models by family (pinned and installed from the catalog together, in the order the
 * platform lists them, families by name with "Other" last), and in a family by language. Nothing is dropped:
 * a model not installed (the pinned one, before it is installed) is listed too, and says so.
 */
export const onnxGroups = (engines: OnnxEngine[]): OnnxFamilyGroup[] => {
  const by = new Map<string, OnnxEngine[]>();
  for (const e of engines) by.set(e.family || "", [...(by.get(e.family || "") ?? []), e]);
  return [...by.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
    .map(([family, list]) => {
      const langs = new Map<string, OnnxEngine[]>();
      for (const e of list) langs.set(e.language || "other", [...(langs.get(e.language || "other") ?? []), e]);
      return {
        family,
        title: family ? cap(family) : "Other",
        languages: [...langs.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([language, engines]) => ({ language, engines })),
        installed: list.filter((e) => e.installed).length,
        total: list.length,
      };
    });
};

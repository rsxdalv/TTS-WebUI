import { familyTitle, onnxHref, type OnnxEngine, type OnnxShape } from "./onnxEngines";

/** One family of the overview (Kitten, Piper, ...): its models by language. */
export type OnnxFamilyGroup = {
  family: string;
  /** "Kitten", "Piper"; a model with no family is under "Other". */
  title: string;
  languages: { language: string; engines: OnnxEngine[] }[];
  installed: number;
  total: number;
};

/** What a shape is called on the listing, in the order shown; the models of the last four run on a page per shape. */
const SHAPES: { shape: OnnxShape; title: string }[] = [
  { shape: "speech", title: "Speech" },
  { shape: "transcribe", title: "Transcribe" },
  { shape: "process", title: "Enhance and separate" },
  { shape: "analyze", title: "Analyze audio" },
  { shape: "punctuate", title: "Punctuate" },
];

export type OnnxShapeGroup = { shape: OnnxShape; title: string; groups: OnnxFamilyGroup[] };

/** The listing of /onnx: by what a model does, then by family and language. A shape with no model is left out. */
export const onnxShapeGroups = (engines: OnnxEngine[]): OnnxShapeGroup[] =>
  SHAPES.flatMap(({ shape, title }) => {
    const list = engines.filter((e) => (e.shape ?? "speech") === shape);
    return list.length ? [{ shape, title, groups: onnxGroups(list) }] : [];
  });

/**
 * The models of one shape by family (pinned and installed from the catalog together, in the order the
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
        title: family ? familyTitle(family) : "Other",
        languages: [...langs.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([language, engines]) => ({ language, engines })),
        installed: list.filter((e) => e.installed).length,
        total: list.length,
      };
    });
};

/** Where a family's Open button goes: the page of its first installed model; nothing while none is installed. */
export const familyOpenHref = (g: OnnxFamilyGroup): string | undefined => {
  const first = g.languages.flatMap((l) => l.engines).find((e) => e.installed);
  return first && onnxHref(first);
};

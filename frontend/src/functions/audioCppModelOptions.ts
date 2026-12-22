/** The models of the audiocpp platform as its status lists them, and the request options of one. */

/** A request option of a model, as audio.cpp's spec lists it. */
export type ModelOption = {
  name: string;
  type: "int" | "float" | "bool" | "string" | "enum";
  description?: string;
  /** The request fails without it (Maya1's instruct), unless the spec gives a default. */
  required?: boolean;
  default?: number | boolean | string;
  min?: number;
  max?: number;
  values?: string[];
};

export type Model = {
  id: string;
  package: string;
  name: string;
  installed: boolean;
  voices: string[];
  default_voice: string;
  size_mb: number;
  license: string;
  /** The model clones a voice from a reference clip; with no voices it needs one. */
  clone?: boolean;
  /** "optional" or "required" when the model takes the reference clip's transcript; absent when it does not. */
  reference_text?: string;
  /** "streaming" or not, as the platform says. */
  mode?: string;
  /** "tts" (or absent), "sfx" (sound effects) or "music": the last two take a prompt and options, no voice. A speech model may list options too (instruct, guidance_scale ...). */
  task?: string;
  options?: ModelOption[];
  family?: string;
};

/** The value of an option as it goes to the server, or undefined when the field was left alone. */
export const optionValue = (o: ModelOption, v: string | boolean | undefined): number | boolean | string | undefined => {
  if (v === undefined) return undefined;
  if (o.type === "bool") return typeof v === "boolean" ? v : undefined;
  if (typeof v !== "string" || v.trim() === "") return undefined;
  if (o.type === "int" || o.type === "float") {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return v;
};

/** Options that have a field of their own on the page (the reference clip's transcript), so no generic one. */
const OWN_FIELD = new Set(["reference_text"]);

/** The options shown as generic fields. */
export const shownOptions = (model: Pick<Model, "options">): ModelOption[] =>
  (model.options ?? []).filter((o) => !OWN_FIELD.has(o.name));

/** True when the option has to be filled in before the model can run: required and no default to fall back on. */
export const mustFill = (o: ModelOption): boolean => !!o.required && (o.default === undefined || o.default === "");

/** The required options (without a default) the user has not filled in yet. */
export const missingOptions = (
  model: Pick<Model, "options">,
  values: Record<string, string | boolean | undefined>
): ModelOption[] => shownOptions(model).filter((o) => mustFill(o) && optionValue(o, values[o.name]) === undefined);

export type Status = {
  supported: boolean;
  ready: boolean;
  detail: string;
  version: string;
  row?: string;
  models: Model[];
  server: { running: boolean; busy: boolean; models: string[] };
};

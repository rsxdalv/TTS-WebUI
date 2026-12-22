/** What the /audiocpp listing needs of a model (the platform's status lists it; see functions/audioCppModelOptions.ts). */
export type ListedModel = { id: string; name: string; installed: boolean };

/**
 * The models the /audiocpp listing shows: the installed ones, by name. The platform knows dozens of models in this
 * version; the ones not installed are installed through the Extensions pages, not listed here.
 */
export const listedModels = <T extends ListedModel>(models: T[]): T[] =>
  models.filter((m) => m.installed).sort((a, b) => a.name.localeCompare(b.name));

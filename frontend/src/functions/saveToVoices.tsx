import { saveGenerationToVoices } from "./historyActions";

/** Copies a Bark generation's .npz (given as the .ogg path) into voices/, through the Go server. */
export const saveToVoices = (api_filename?: string) => {
  const npz = api_filename?.replace(".ogg", ".npz");
  if (npz) saveGenerationToVoices(npz).catch((e) => console.error("Save to voices failed:", e));
};

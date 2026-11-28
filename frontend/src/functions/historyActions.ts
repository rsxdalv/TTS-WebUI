import { goSendJson } from "./goData";

/**
 * What the History cards do to a generation, through the Go server
 * (/api/go-data/outputs-*, core/react_ui_backend/data_outputs_write.go). The
 * Gradio History tabs that used to answer these are gone; nothing here needs
 * Gradio. Each call rejects with the server's message (a name that exists, a
 * path that is not a generation, ...), which the pages show.
 *
 * `folder` is a card's folder_root ("outputs\<folder>", "favorites\...",
 * "collections\<name>\<folder>").
 */

/** Removes the generation folder from the disk. It cannot be undone. */
export const deleteGeneration = (folder: string) =>
  goSendJson<{ ok: boolean }>("POST", "/api/go-data/outputs-delete", { directory: folder });

/** Opens the folder in the file manager of the computer the app runs on. */
export const openGenerationFolder = (folder: string) =>
  goSendJson<{ ok: boolean }>("POST", "/api/go-data/outputs-open", { directory: folder });

/** Saves a copy into a collection: "outputs", "favorites" or "collections/<name>". Never overwrites. */
export const saveGenerationTo = (folder: string, to: string) =>
  goSendJson<{ ok: boolean }>("POST", "/api/go-data/outputs-save", { directory: folder, to });

/** Copies a Bark generation's .npz into voices/. */
export const saveGenerationToVoices = (npz: string) =>
  goSendJson<{ ok: boolean }>("POST", "/api/go-data/outputs-save-voice", { npz });

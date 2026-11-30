import type { Extension } from "./types";

/**
 * The text an entry's Install button hands to the Add from JSON panel (components/ExtensionJsonPanel): what the web
 * catalog's iframe sent in its `install-extension` message, now from the native catalog. The panel only previews it;
 * adding it to extensions.external.json and installing stay behind that panel's buttons.
 *
 * The entry goes as the catalog holds it. What this machine knows about it (`installed`, `version`) is not part of the
 * entry and is left out.
 */
export const installText = (e: Extension): string => {
  const { installed: _installed, version: _version, ...entry } = e;
  return JSON.stringify(entry, null, 2);
};

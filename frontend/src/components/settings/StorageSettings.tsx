import React from "react";
import { ExtensionHuggingFaceCacheManager } from "../ExtensionHuggingFaceCacheManager";

/**
 * What the app keeps on disk, and what can be cleared. Today that is the Hugging Face cache (the same manager as
 * /extensions/huggingface_cache_manager); where the cache lives is set under Model location.
 */
export const StorageSettings = () => (
  <div className="flex w-full flex-col gap-4">
    <div>
      <h2 className="text-lg font-semibold">Storage</h2>
      <p className="text-sm text-muted-foreground">
        See what is stored on disk and delete what you do not need. Where the Hugging Face cache lives is set under
        Model location.
      </p>
    </div>
    <ExtensionHuggingFaceCacheManager />
  </div>
);

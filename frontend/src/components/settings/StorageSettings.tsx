import React from "react";
import { ExtensionHuggingFaceCacheManager } from "../ExtensionHuggingFaceCacheManager";
import { DiskSummary } from "./DiskSummary";
import { ModelLocationSettings } from "./ModelLocationSettings";

/**
 * What the app keeps on disk: how full the disk is and what the app takes, where the model caches live (Model
 * location, saved to .env), and the Hugging Face cache with its delete buttons (the same manager as
 * /extensions/huggingface_cache_manager).
 */
export const StorageSettings = () => (
  <div className="flex w-full flex-col gap-8">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-semibold">Storage</h2>
      <p className="text-sm text-muted-foreground">
        What is stored on disk, where the model caches live, and what you can delete.
      </p>
    </div>
    <DiskSummary />
    <ModelLocationSettings />
    <ExtensionHuggingFaceCacheManager />
  </div>
);

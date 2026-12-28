import React from "react";
import { ExtensionHuggingFaceCacheManager } from "../ExtensionHuggingFaceCacheManager";
import { OwnerOnly } from "../OwnerOnly";
import { DiskSummary } from "./DiskSummary";
import { ModelLocationSettings } from "./ModelLocationSettings";
import { PlatformModels, PlatformOverview } from "./PlatformStorage";

/**
 * Settings > Storage: how full the disk is and what the app takes, and what each native platform keeps (the
 * overview). The subsections are in the window's sidebar under Storage (STORAGE_PAGES): audio.cpp and ONNX with their
 * models and a delete button each, where the model caches live (Model location, saved to .env), and the Hugging Face
 * cache with its delete buttons (the same manager as /extensions/huggingface_cache_manager). Someone on a share link
 * gets none of these pages: all of them are about the owner's disk.
 */
export const StorageSettings = () => (
  <StorageOwnerOnly title="Storage">
    <div className="flex w-full flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Storage</h2>
        <p className="text-sm text-muted-foreground">
          What is stored on disk, where the model caches live, and what you can delete.
        </p>
      </div>
      <DiskSummary />
      <PlatformOverview />
    </div>
  </StorageOwnerOnly>
);

const StorageOwnerOnly = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <OwnerOnly title={title} what="what is stored on their computer">
    {children}
  </OwnerOnly>
);

const page = (id: string, label: string, content: React.ReactNode) => ({
  id,
  label,
  render: () => <StorageOwnerOnly title={label}>{content}</StorageOwnerOnly>,
});

/** The pages under Storage in the Settings window's sidebar, in order. The id of a platform is its folder under platforms/. */
export const STORAGE_PAGES: { id: string; label: string; render: () => React.ReactNode }[] = [
  page("audiocpp", "audio.cpp", <PlatformModels platform="audiocpp" />),
  page("onnx", "ONNX", <PlatformModels platform="onnx" />),
  page("model-location", "Model location", <ModelLocationSettings />),
  page("huggingface", "Hugging Face cache", <ExtensionHuggingFaceCacheManager />),
];

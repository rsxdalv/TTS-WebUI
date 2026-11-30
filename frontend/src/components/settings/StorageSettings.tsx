import React from "react";
import { ExtensionHuggingFaceCacheManager } from "../ExtensionHuggingFaceCacheManager";
import { DiskSummary } from "./DiskSummary";
import { ModelLocationSettings } from "./ModelLocationSettings";
import { PlatformStorage } from "./PlatformStorage";

/** The subsections of the page, in order; the jump links at the top scroll to them. */
const SECTIONS = [
  { id: "storage-disk", label: "Disk" },
  { id: "storage-platforms", label: "Platforms" },
  { id: "storage-location", label: "Model location" },
  { id: "storage-hf", label: "Hugging Face cache" },
];

const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

/**
 * What the app keeps on disk, in subsections: how full the disk is and what the app takes (Disk), what the
 * native platforms keep, model by model (Platforms: audio.cpp, ONNX), where the model caches live (Model
 * location, saved to .env), and the Hugging Face cache with its delete buttons (the same manager as
 * /extensions/huggingface_cache_manager).
 */
export const StorageSettings = () => (
  <div className="flex w-full flex-col gap-8">
    <div className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Storage</h2>
      <p className="text-sm text-muted-foreground">
        What is stored on disk, where the model caches live, and what you can delete.
      </p>
      <nav aria-label="On this page" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => jump(s.id)}
            className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {s.label}
          </button>
        ))}
      </nav>
    </div>
    <section id="storage-disk" className="scroll-mt-4">
      <DiskSummary />
    </section>
    <section id="storage-platforms" className="flex scroll-mt-4 flex-col gap-3" aria-label="Platforms">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">Platforms</h3>
        <p className="text-sm text-muted-foreground">
          What the native platforms keep under <code>platforms/</code>: their runtime and the installed models, by size.
        </p>
      </div>
      <PlatformStorage />
    </section>
    <section id="storage-location" className="scroll-mt-4">
      <ModelLocationSettings />
    </section>
    <section id="storage-hf" className="scroll-mt-4">
      <ExtensionHuggingFaceCacheManager />
    </section>
  </div>
);

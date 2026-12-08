/**
 * The audio.cpp studios: one page per model family (/audiocpp-ui/<family>), built from the parts in kit.tsx.
 * A studio is one file, families/<family>.tsx, whose default export is a FamilyUi; the file name is the family
 * id of the platform's status. Nothing else has to be registered (registry.ts finds the files).
 */
import type React from "react";
import type { Model, Status } from "../pages/audiocpp";
import type { Run } from "./useRun";

export type UiModel = Model & {
  family?: string;
  group_title?: string;
  languages?: string[];
  needs_reference?: boolean;
  commercial_use?: string;
  verified?: boolean;
  variant_label?: string;
};

export type UiStatus = Omit<Status, "models"> & { models: UiModel[] };

/** The section of the studio index a family is listed in. */
export type UiGroup = "preset" | "clone" | "design" | "expressive" | "music" | "convert";

export type FamilyView = {
  /** In the address as ?view=. */
  id: string;
  /** The tab's text. Tabs show only when there is more than one view. */
  label: string;
  /** One line under the tabs. */
  hint?: string;
  View: React.FC<{ run: Run }>;
};

export type FamilyUi = {
  title: string;
  /** One or two plain sentences: what this model is good at. */
  tagline: string;
  group: UiGroup;
  /** The text (or prompt) a new visitor starts with. */
  sample?: string;
  views: FamilyView[];
};

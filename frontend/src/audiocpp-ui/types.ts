/**
 * The audio.cpp studios: one page per model family (/audiocpp-ui/<family>), built from the parts in kit.tsx.
 * A studio is one file, families/<family>.tsx, whose default export is a FamilyUi; the file name is the family
 * id of the platform's status. Nothing else has to be registered (registry.ts finds the files).
 */
import type React from "react";
import type { Model, Status } from "../functions/audioCppModelOptions";
import type { Run } from "./useRun";

export type UiModel = Model & {
  family?: string;
  group_title?: string;
  languages?: string[];
  needs_reference?: boolean;
  commercial_use?: string;
  verified?: boolean;
  variant_label?: string;
  /** The model turns speech into text (task "asr", or a speech model whose family does both). */
  transcribes?: boolean;
  /** The longest recording it hears, when it has a limit. */
  max_seconds?: number;
  /** A music model that plays along with a recording: it takes a track, a style clip, and its prompt may be empty. */
  accompanies?: boolean;
  /** Why the installed audio.cpp cannot run this model (its family is in no pinned release); empty when it can. */
  needs_engine?: string;
};

export type UiStatus = Omit<Status, "models"> & { models: UiModel[] };

/** The section of the studio index a family is listed in. */
export type UiGroup = "preset" | "clone" | "design" | "expressive" | "music" | "convert" | "stt";

export type FamilyView = {
  /** In the address as ?view=. */
  id: string;
  /** The tab's text. Tabs show only when there is more than one view. */
  label: string;
  /** One line under the tabs. */
  hint?: string;
  /**
   * "transcribe" for a speech-to-text view of a model whose task is speech (LFM-Audio, FireRedAudio, Ming): the
   * run then takes audio and answers text. A model whose task is asr transcribes in every view.
   */
  kind?: "transcribe";
  View: React.FC<{ run: Run }>;
};

export type FamilyUi = {
  title: string;
  /** One or two plain sentences: what this model is good at. */
  tagline: string;
  group: UiGroup;
  /** The text (or prompt) a new visitor starts with. */
  sample?: string;
  /** What to ask for while the text box is empty, when it is neither text to speak nor a prompt ("write the lyrics"). */
  textNeeded?: string;
  views: FamilyView[];
};

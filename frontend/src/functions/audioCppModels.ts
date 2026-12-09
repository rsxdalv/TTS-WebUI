import React from "react";
import { goGetJson } from "./goData";

/** A model of the audiocpp platform as the menu needs it. */
export type AudioCppModel = {
  id: string;
  name: string;
  installed: boolean;
  /** The model family audio.cpp reports ("kokoro_tts", "chatterbox_turbo", ...). */
  family?: string;
  /** What the platform says it is another build of: the extension package of the Python model. */
  build_of?: string;
  /** Models of a family with no Python build that fold into one entry: its id (the About page's too) and title. */
  group?: string;
  group_title?: string;
  /** A short name for the menu when the platform name is long ("English q8"). */
  variant_label?: string;
  /** What the model does: absent or "tts" (speech), "sfx", "music", "vc" (voice conversion), "sep" (stem separation), "asr" (speech to text). */
  task?: string;
};

/**
 * The page of one model: /audiocpp/<id>, where speech, sound and music are generated. A model that takes audio in
 * (voice conversion "vc", stem separation "sep") opens the convert-and-separate page with it picked.
 */
export const audioCppModelHref = (id: string, task?: string) =>
  task === "vc" || task === "sep"
    ? `/audiocpp-process?model=${encodeURIComponent(id)}`
    : `/audiocpp/${encodeURIComponent(id)}`;

/** One request per page load; a failure is asked again by the next page. */
let pending: Promise<AudioCppModel[]> | null = null;
const askOnce = (): Promise<AudioCppModel[]> => {
  if (!pending) {
    pending = goGetJson<{ models?: AudioCppModel[] }>(
      "/api/go-data/audiocpp/status"
    ).then((s) => s.models ?? []);
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
};

/** Asked again by the next page: after a model was removed (Settings > Storage). */
export const refreshAudioCppModels = () => {
  pending = null;
};

/** The models the menu lists under audio.cpp, or null while unknown (loading, or the Go server did not answer). */
export const useAudioCppModels = (): AudioCppModel[] | null => {
  const [models, setModels] = React.useState<AudioCppModel[] | null>(null);
  React.useEffect(() => {
    let live = true;
    askOnce()
      .then((m) => live && setModels(m))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return models;
};

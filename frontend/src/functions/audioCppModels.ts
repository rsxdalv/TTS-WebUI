import React from "react";
import { goGetJson } from "./goData";

/** A model of the audiocpp platform as the menu needs it. */
export type AudioCppModel = {
  id: string;
  name: string;
  installed: boolean;
  /** The model family audio.cpp reports ("kokoro_tts", "chatterbox_turbo", ...). */
  family?: string;
};

/** The page of one model: /audiocpp/<id>. */
export const audioCppModelHref = (id: string) =>
  `/audiocpp/${encodeURIComponent(id)}`;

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

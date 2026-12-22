/** The body of POST speech, for the models that take a prompt (or text), a voice or reference clip, and request options. */
export type SpeechInputs = {
  model: { id: string; reference_text?: string };
  text: string;
  voice: string;
  /** A sound or music model: it has no voices, so none is sent. */
  prompted: boolean;
  options: Record<string, number | boolean | string>;
  /** Base64 WAV of the clip that is the voice to clone, or for a model that plays along the style clip. */
  reference?: string;
  referenceText?: string;
  /** Base64 WAV of the track a model that plays along (Magenta RealTime 3) listens to. */
  track?: string;
};

export const speechBody = ({ model, text, voice, prompted, options, reference, referenceText = "", track }: SpeechInputs) => {
  const sent = { ...options };
  // The track sets the length of the result: the model refuses a duration alongside one.
  if (track) delete sent.duration_sec;
  return {
    model: model.id,
    input: text,
    voice: prompted || reference ? "" : voice,
    ...(Object.keys(sent).length > 0 ? { options: sent } : {}),
    ...(track ? { audio: track } : {}),
    ...(reference ? { reference, reference_text: model.reference_text ? referenceText.trim() : "" } : {}),
  };
};

/**
 * Everything a studio does with its model: the inputs, one run at a time (POST speech for text and prompts, POST
 * process for models that take audio, POST transcribe for speech to text), cancel, and the takes made in this browser. Inputs and takes are kept in
 * localStorage per family, so a reload or a change of variant loses nothing.
 */
import React from "react";
import { missingOptions, optionValue, shownOptions, type ModelOption } from "../functions/audioCppModelOptions";
import { errorText, goSendJson } from "../functions/goData";
import { referenceClip } from "../functions/referenceWav";
import { inputAudio } from "../functions/audioInput";
import { runTranscribe, TRANSCRIBE_MAX_SECONDS, TRANSCRIBE_RATE, type Transcript } from "../functions/audiocppTranscribe";
import { speechBody } from "./speechBody";
import { buildProcessBody, fileUrl, runProcess, stemLabel, type ProcessModel } from "../functions/audiocppProcess";
import type { UiModel, UiStatus } from "./types";

export type Values = Record<string, string | boolean>;

export type TakeFile = { name: string; url: string; seconds: number };

/** One finished run, with what made it. */
export type Take = {
  at: number;
  folder: string;
  model: string;
  text: string;
  voice: string;
  values: Values;
  files: TakeFile[];
  /** Set for a speech-to-text run, which makes no files. */
  transcript?: Transcript;
};

type Inputs = { text: string; voice: string; values: Values; refText: string };

const MAX_TAKES = 20;

/** State kept in localStorage; for a view's own fields (dialogue lines, lyrics) as well. */
export const useStored = <T,>(key: string, initial: T): [T, React.Dispatch<React.SetStateAction<T>>] => {
  const [value, setValue] = React.useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  React.useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // full or blocked storage: the page still works
    }
  }, [key, value]);
  return [value, setValue];
};

const isProcess = (m: UiModel) => m.task === "vc" || m.task === "sep";
const isPrompted = (m: UiModel) => m.task === "sfx" || m.task === "music";

export const useRun = ({
  family,
  model,
  status,
  reload,
  sample,
  textNeeded,
  transcribe: transcribeView,
}: {
  family: string;
  model: UiModel;
  status: UiStatus;
  reload: () => void;
  sample?: string;
  textNeeded?: string;
  /** The view transcribes (a speech model whose family also does speech to text). */
  transcribe?: boolean;
}) => {
  const blank: Inputs = { text: sample ?? "", voice: "", values: {}, refText: "" };
  const main = useStored<Inputs>(`audiocpp-ui:${family}`, blank);
  // A speech model's transcribe view keeps its own settings: its speech options must not go with a transcription.
  const side = useStored<Inputs>(`audiocpp-ui:${family}:transcribe`, blank);
  const [inputs, setInputs] = transcribeView && model.task !== "asr" ? side : main;
  const [allTakes, setTakes] = useStored<Take[]>(`audiocpp-ui:${family}:takes`, []);
  const [reference, setReference] = React.useState<File | null>(null);
  const [input, setInput] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState("");

  const { text, values, refText } = inputs;
  const transcribes = model.task === "asr" || !!transcribeView;
  const takes = allTakes.filter((t) => !!t.transcript === transcribes);
  const process = isProcess(model);
  const prompted = isPrompted(model);
  /** A music model that plays along with a track (Magenta RealTime 3): `input` is the track, `reference` its style clip. */
  const accompanies = prompted && !!model.accompanies;
  const voice = model.voices.includes(inputs.voice) ? inputs.voice : model.default_voice;
  const takesReference = transcribes ? false : process ? !!model.needs_reference : !prompted && !!model.clone;

  const patch = React.useCallback((p: Partial<Inputs>) => setInputs((i) => ({ ...i, ...p })), [setInputs]);
  const setText = React.useCallback((t: string) => patch({ text: t }), [patch]);
  const setVoice = React.useCallback((v: string) => patch({ voice: v }), [patch]);
  const setRefText = React.useCallback((t: string) => patch({ refText: t }), [patch]);
  /** undefined puts the option back to the model's own default (it is not sent). */
  const setValue = React.useCallback(
    (name: string, v: string | boolean | undefined) =>
      setInputs((i) => {
        const next = { ...i.values };
        if (v === undefined) delete next[name];
        else next[name] = v;
        return { ...i, values: next };
      }),
    [setInputs]
  );
  const option = (name: string): ModelOption | undefined => shownOptions(model).find((o) => o.name === name);

  const blockers: string[] = [];
  if (!status.ready) blockers.push("the audio.cpp platform is not installed");
  else if (!model.installed) blockers.push("this model is not installed");
  if (transcribes && !input) blockers.push("choose or record some audio");
  if (process && !input) blockers.push("choose an input file");
  // A model that plays along may have no prompt: with no style it plays "masked", the track alone steers it.
  if (!transcribes && !process && !accompanies && text.trim() === "") blockers.push(textNeeded ?? (prompted ? "write a prompt" : "write some text"));
  if (model.needs_engine) blockers.push("the installed audio.cpp is too old for this model");
  if (process && model.needs_reference && !reference) blockers.push("choose a reference voice");
  if (takesReference && reference && model.reference_text === "required" && !refText.trim())
    blockers.push("write what the reference clip says");
  for (const o of missingOptions(model, values)) blockers.push(`fill in ${o.name}`);

  const sentOptions = () => {
    const out: Record<string, number | boolean | string> = {};
    for (const o of shownOptions(model)) {
      const v = optionValue(o, values[o.name]);
      if (v !== undefined) out[o.name] = v;
    }
    return out;
  };

  const generate = async () => {
    setBusy(true);
    setError("");
    setNote(status.server.running ? "Working..." : "Starting the audio.cpp server and loading the model...");
    try {
      const ref = (takesReference || accompanies) && reference ? await referenceClip(reference) : null;
      const track = accompanies && input ? await inputAudio(input) : null;
      let take: Take;
      const label = accompanies ? text.trim() || (input ? `Accompany ${input.name}` : "No style") : text;
      const base = { at: Date.now(), model: model.id, text: process || transcribes ? input!.name : label, values: { ...values } };
      if (transcribes) {
        const clip = await referenceClip(input!, TRANSCRIBE_MAX_SECONDS, TRANSCRIBE_RATE);
        const options = sentOptions();
        const transcript = await runTranscribe({
          model: model.id,
          audio: clip.base64,
          ...(Object.keys(options).length > 0 ? { options } : {}),
        });
        take = { ...base, folder: "", voice: "", files: [], transcript: { ...transcript, cut: clip.cut } };
      } else if (process) {
        const audio = await inputAudio(input!);
        const mine: Values = {};
        for (const o of shownOptions(model)) if (values[o.name] !== undefined) mine[o.name] = values[o.name];
        const r = await runProcess(
          buildProcessBody({
            model: model as ProcessModel,
            audio: audio.base64,
            reference: ref?.base64,
            referenceText: refText,
            options: mine,
          })
        );
        take = {
          ...base,
          folder: r.folder,
          voice: "",
          files: r.files.map((f) => ({ name: stemLabel(f.name), url: fileUrl(f.wav), seconds: f.seconds })),
        };
      } else {
        const clip = await goSendJson<{ folder: string; wav: string; seconds: number; voice: string }>(
          "POST",
          "/api/go-data/audiocpp/speech",
          speechBody({
            model,
            text,
            voice,
            prompted,
            options: sentOptions(),
            reference: ref?.base64,
            referenceText: refText,
            track: track?.base64,
          })
        );
        take = {
          ...base,
          folder: clip.folder,
          voice: clip.voice,
          files: [{ name: "Output", url: fileUrl(clip.wav), seconds: clip.seconds }],
        };
      }
      setTakes((t) => [take, ...t].slice(0, MAX_TAKES));
      setNote("");
    } catch (e) {
      const msg = errorText(e);
      if (/cancelled/i.test(msg)) setNote(transcribes ? "Cancelled." : "Cancelled. Nothing was saved.");
      else {
        setNote("");
        setError(msg);
      }
    } finally {
      setBusy(false);
      setCancelling(false);
      reload();
    }
  };

  const cancel = async () => {
    setCancelling(true);
    try {
      await goSendJson("POST", "/api/go-data/audiocpp/cancel", {});
    } catch (e) {
      setError(errorText(e));
    }
  };

  return {
    family,
    model,
    status,
    process,
    prompted,
    accompanies,
    transcribes,
    takesReference,
    text,
    setText,
    voice,
    setVoice,
    values,
    setValue,
    option,
    reference,
    setReference,
    refText,
    setRefText,
    input,
    setInput,
    busy,
    cancelling,
    note,
    error,
    blockers,
    generate,
    cancel,
    takes,
    /** Puts a take's text, voice and options back into the form (files are not kept). */
    reuse: (t: Take) =>
      patch({ values: t.values, ...(process || transcribes ? {} : { text: t.text, voice: t.voice }) }),
    /** Clears the list shown: transcripts or audio, not the other. */
    clearTakes: () => setTakes((all) => all.filter((t) => !!t.transcript !== transcribes)),
    reset: () => patch({ text: sample ?? "", voice: "", values: {}, refText: "" }),
  };
};

export type Run = ReturnType<typeof useRun>;

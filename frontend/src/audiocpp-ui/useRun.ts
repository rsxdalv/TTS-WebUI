/**
 * Everything a studio does with its model: the inputs, one run at a time (POST speech for text and prompts, POST
 * process for models that take audio), cancel, and the takes made in this browser. Inputs and takes are kept in
 * localStorage per family, so a reload or a change of variant loses nothing.
 */
import React from "react";
import { missingOptions, optionValue, shownOptions, type ModelOption } from "../pages/audiocpp";
import { errorText, goSendJson } from "../functions/goData";
import { referenceClip } from "../functions/referenceWav";
import { inputAudio } from "../functions/audioInput";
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
}: {
  family: string;
  model: UiModel;
  status: UiStatus;
  reload: () => void;
  sample?: string;
}) => {
  const [inputs, setInputs] = useStored<Inputs>(`audiocpp-ui:${family}`, {
    text: sample ?? "",
    voice: "",
    values: {},
    refText: "",
  });
  const [takes, setTakes] = useStored<Take[]>(`audiocpp-ui:${family}:takes`, []);
  const [reference, setReference] = React.useState<File | null>(null);
  const [input, setInput] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState("");

  const { text, values, refText } = inputs;
  const process = isProcess(model);
  const prompted = isPrompted(model);
  const voice = model.voices.includes(inputs.voice) ? inputs.voice : model.default_voice;
  const takesReference = process ? !!model.needs_reference : !prompted && !!model.clone;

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
  if (process && !input) blockers.push("choose an input file");
  if (!process && text.trim() === "") blockers.push(prompted ? "write a prompt" : "write some text");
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
      const ref = takesReference && reference ? await referenceClip(reference) : null;
      let take: Take;
      const base = { at: Date.now(), model: model.id, text: process ? input!.name : text, values: { ...values } };
      if (process) {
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
        const options = sentOptions();
        const clip = await goSendJson<{ folder: string; wav: string; seconds: number; voice: string }>(
          "POST",
          "/api/go-data/audiocpp/speech",
          {
            model: model.id,
            input: text,
            voice: prompted || ref ? "" : voice,
            ...(Object.keys(options).length > 0 ? { options } : {}),
            ...(ref ? { reference: ref.base64, reference_text: model.reference_text ? refText.trim() : "" } : {}),
          }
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
      if (/cancelled/i.test(msg)) setNote("Cancelled. Nothing was saved.");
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
      patch({ values: t.values, ...(process ? {} : { text: t.text, voice: t.voice }) }),
    clearTakes: () => setTakes([]),
    reset: () => patch({ text: sample ?? "", voice: "", values: {}, refText: "" }),
  };
};

export type Run = ReturnType<typeof useRun>;

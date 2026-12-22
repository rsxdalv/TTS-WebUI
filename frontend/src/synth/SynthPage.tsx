import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AudioPlayer } from "@/components/MemoizedWaveSurferPlayer";
import { encodeWav, stampedName } from "@/components/audio/audioUtils";
import useLocalStorage from "@/hooks/useLocalStorage";
import * as api from "./api";
import { Keyboard } from "./Keyboard";
import { parseScore, type Pcm } from "./notes";
import { listPresets, openLiveSoundfont, readMidiFile, renderSoundfont, scoreToMidi, type Preset } from "./soundfont";
import { openLiveTone, renderTone } from "./toneEngine";
import { parsePatch, PATCH_PROMPT, PATCHES } from "./tonePatch";

type Engine = "soundfont" | "tone";
type Result = { url: string; wav: Blob; name: string; meta: api.SynthMeta };

const EXAMPLES: Record<string, string> = {
  Melody: "C4 E4 G4 C5 | B4:0.5 G4:0.5 A4 G4:2",
  Chords: "C3+E4+G4:2 A2+C4+E4:2 | F2+C4+F4+A4:2 G2+B3+D4+G4:2",
  "Bass line": "C2:0.5 C2:0.5 C3:0.5 r:0.5 Eb2:0.5 F2:0.5 G2:0.5 Bb2:0.5",
  "Drum beat": "C2+F#2:0.5 F#2:0.5 D2+F#2:0.5 F#2:0.5 C2+F#2:0.5 C2+F#2:0.5 D2+F#2:0.5 A#2:0.5",
};

const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

type Live = { down: (midi: number) => void; up: (midi: number) => void; close: () => void };

/** Keys that play while held. `open` makes the instrument on the first key and again when `identity` changes. */
const useLiveKeys = (open: () => Promise<Live>, identity: string, onError: (text: string) => void) => {
  const live = useRef<Promise<Live> | null>(null);
  const ready = useRef(false);
  const held = useRef(new Set<number>());
  const opener = useRef(open);
  opener.current = open;

  const close = useCallback(() => {
    const old = live.current;
    live.current = null;
    ready.current = false;
    held.current.clear();
    old?.then((instrument) => instrument.close()).catch(() => {});
  }, []);
  useEffect(() => close, [identity, close]);

  return {
    close,
    down: (midi: number) => {
      held.current.add(midi);
      live.current ??= opener.current();
      live.current.then(
        (instrument) => {
          ready.current = true;
          instrument.down(midi);
          // The first press also loads the instrument. A key let go meanwhile still gets a short note.
          if (!held.current.has(midi)) setTimeout(() => instrument.up(midi), 400);
        },
        (error) => {
          live.current = null;
          onError(message(error));
        }
      );
    },
    up: (midi: number) => {
      if (!held.current.delete(midi) || !ready.current) return;
      live.current?.then((instrument) => instrument.up(midi)).catch(() => {});
    },
  };
};

export const SynthPage = () => {
  const [engine, setEngine] = useLocalStorage<Engine>("synth.engine", "soundfont");
  const [notes, setNotes] = useLocalStorage("synth.notes", EXAMPLES.Melody);
  const [tempo, setTempo] = useLocalStorage("synth.tempo", 120);
  const [patchText, setPatchText] = useLocalStorage("synth.patch", PATCHES["Soft lead"]);
  const [presetId, setPresetId] = useLocalStorage("synth.preset", "m:0:0:0");
  const [bankName, setBankName] = useLocalStorage("synth.soundfont", "GeneralUser-GS.sf2");
  const [octave, setOctave] = useState(48);

  const [fonts, setFonts] = useState<api.Soundfonts | null>(null);
  const [bank, setBank] = useState<{ name: string; data: ArrayBuffer; presets: Preset[] } | null>(null);
  const [midiFile, setMidiFile] = useState<File | null>(null);

  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [saved, setSaved] = useState("");
  const [copied, setCopied] = useState(false);

  const preset = bank?.presets.find((p) => p.id === presetId) ?? bank?.presets[0];

  const refreshFonts = useCallback(() => api.listSoundfonts().then(setFonts, (e) => setError(message(e))), []);
  useEffect(() => {
    void refreshFonts();
  }, [refreshFonts]);

  // The chosen SoundFont, or the first one there is.
  const chosen = fonts?.soundfonts.find((f) => f.name === bankName)?.name ?? fonts?.soundfonts[0]?.name;
  useEffect(() => {
    if (!chosen) return;
    let current = true;
    setBank(null);
    api
      .readSoundfont(chosen)
      .then((data) => current && setBank({ name: chosen, data, presets: listPresets(data) }))
      .catch((e) => current && setError(`${chosen}: ${message(e)}`));
    return () => {
      current = false;
    };
  }, [chosen]);

  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  const soundfontKeys = useLiveKeys(
    async () => {
      if (!bank) throw new Error("The SoundFont is still loading.");
      const live = await openLiveSoundfont(bank.data);
      return {
        down: (midi) => presetRef.current && live.down(midi, presetRef.current),
        up: (midi) => presetRef.current && live.up(midi, presetRef.current),
        close: live.close,
      };
    },
    bank?.name ?? "",
    setError
  );
  const presetRef = useRef(preset);
  presetRef.current = preset;

  const toneKeys = useLiveKeys(async () => openLiveTone(parsePatch(patchText)), patchText, setError);
  const keys = engine === "tone" ? toneKeys : soundfontKeys;

  const run = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };

  const publish = (pcm: Pcm, name: string, params: Record<string, unknown>) => {
    const wav = new Blob([encodeWav(pcm)], { type: "audio/wav" });
    setSaved("");
    setResult({
      url: URL.createObjectURL(wav),
      wav,
      name: stampedName("synth"),
      meta: { name, duration: pcm.channels[0].length / pcm.rate, sampleRate: pcm.rate, params },
    });
  };

  const generate = () =>
    run("Rendering…", async () => {
      if (engine === "tone") {
        const patch = parsePatch(patchText);
        toneKeys.close(); // Tone.Offline takes over Tone's context while it renders
        publish(await renderTone(patch, parseScore(notes, tempo)), notes, { engine: "tonejs", notes, tempo, patch });
        return;
      }
      if (!bank || !preset) throw new Error("Download or add a SoundFont first.");
      const midi = midiFile ? await readMidiFile(midiFile) : scoreToMidi(parseScore(notes, tempo), preset);
      publish(
        await renderSoundfont(bank.data, midi),
        midiFile ? midiFile.name : notes,
        midiFile
          ? { engine: "soundfont", soundfont: bank.name, midi_file: midiFile.name }
          : { engine: "soundfont", soundfont: bank.name, instrument: preset.name, notes, tempo }
      );
    });

  const download = () =>
    run("Downloading the SoundFont…", async () => {
      await api.downloadDefaultSoundfont();
      await refreshFonts();
    });

  const save = () =>
    result &&
    run("Saving…", async () => {
      const { dir } = await api.saveToHistory(result.wav, result.meta);
      setSaved(dir);
    });

  return (
    <div className="flex w-full max-w-3xl flex-col gap-3">
      <Tabs value={engine} onValueChange={(v) => setEngine(v as Engine)}>
        <TabsList>
          <TabsTrigger value="soundfont">SoundFont instruments</TabsTrigger>
          <TabsTrigger value="tone">Tone.js synth</TabsTrigger>
        </TabsList>

        <TabsContent value="soundfont">
          <Card>
            <CardContent className="flex flex-col gap-3 pt-6">
              {fonts && !fonts.default.installed && (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <Button onClick={download} disabled={!!busy}>
                    Download GeneralUser GS ({Math.round(fonts.default.size / 1e6)} MB)
                  </Button>
                  <span className="text-muted-foreground">
                    Instruments by S. Christian Collins, under{" "}
                    <a className="underline" href="https://github.com/mrbumpy409/GeneralUser-GS" target="_blank" rel="noreferrer">
                      its own licence
                    </a>
                    . You can also copy .sf2 files into data/soundfonts.
                  </span>
                </div>
              )}
              {!!fonts?.soundfonts.length && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">
                    SoundFont
                    <select className={field} value={chosen} onChange={(e) => setBankName(e.target.value)}>
                      {fonts.soundfonts.map((f) => (
                        <option key={f.name}>{f.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm">
                    Instrument {midiFile && <span className="text-muted-foreground">(keys only: the file picks its own)</span>}
                    <select className={field} value={preset?.id ?? ""} onChange={(e) => setPresetId(e.target.value)} disabled={!bank}>
                      {!bank && <option value="">Loading…</option>}
                      {bank?.presets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.isDrum ? "Drums: " : `${p.program + 1}. `}
                          {p.name}
                          {!p.isDrum && p.bankMSB ? ` (variation ${p.bankMSB})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm sm:col-span-2">
                    MIDI file (used instead of the notes below)
                    <span className="flex items-center gap-2">
                      <input
                        key={midiFile ? "chosen" : "empty"}
                        type="file"
                        accept=".mid,.midi,.rmi,.kar"
                        className={field}
                        onChange={(e) => setMidiFile(e.target.files?.[0] ?? null)}
                      />
                      {midiFile && (
                        <Button type="button" variant="outline" onClick={() => setMidiFile(null)}>
                          Remove {midiFile.name}
                        </Button>
                      )}
                    </span>
                  </label>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="tone">
          <Card>
            <CardContent className="flex flex-col gap-2 pt-6">
              <div className="flex flex-wrap gap-2">
                {Object.entries(PATCHES).map(([name, text]) => (
                  <Button key={name} variant={patchText === text ? "default" : "outline"} size="sm" onClick={() => setPatchText(text)}>
                    {name}
                  </Button>
                ))}
              </div>
              <label className="text-sm">
                Patch (JSON)
                <textarea className={`${field} h-56 font-mono`} spellCheck={false} value={patchText} onChange={(e) => setPatchText(e.target.value)} />
              </label>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigator.clipboard.writeText(PATCH_PROMPT).then(() => setCopied(true), (e) => setError(message(e)))}
                >
                  {copied ? "Copied" : "Copy instructions for an AI"}
                </Button>
                Paste them into a chat, describe the sound, and paste the JSON back here.
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Card>
        <CardContent className="flex flex-col gap-2 pt-6">
          <Keyboard from={octave} onDown={keys.down} onUp={keys.up} disabled={!!busy || (engine === "soundfont" && !bank)} />
          <div className="flex items-center gap-2 text-sm">
            <Button variant="outline" size="sm" onClick={() => setOctave((o) => Math.max(12, o - 12))}>
              Lower
            </Button>
            <Button variant="outline" size="sm" onClick={() => setOctave((o) => Math.min(96, o + 12))}>
              Higher
            </Button>
            <span className="text-muted-foreground">from C{octave / 12 - 1}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-2 pt-6">
          <label className="text-sm">
            Notes
            <textarea className={`${field} h-20 font-mono`} spellCheck={false} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground">
            C4 is one beat, F#3:0.5 half a beat, C4+E4+G4:2 a chord, r:1 a rest. On a drum kit C2 is the kick, D2 the
            snare and F#2 the hi-hat.
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {Object.entries(EXAMPLES).map(([name, text]) => (
              <Button key={name} variant="outline" size="sm" onClick={() => setNotes(text)}>
                {name}
              </Button>
            ))}
            <label className="ml-auto flex items-center gap-2">
              Tempo
              <input type="number" min={20} max={400} className={`${field} w-24`} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} />
            </label>
            <Button onClick={generate} disabled={!!busy || (engine === "soundfont" && !bank)}>
              Generate
            </Button>
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {busy}
          </p>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
        </CardContent>
      </Card>

      {result && (
        <Card>
          <CardContent className="flex flex-col gap-2 pt-6">
            <AudioPlayer url={result.url} autoplay showDownload downloadName={result.name} />
            <div className="flex items-center gap-2 text-sm">
              <Button variant="outline" onClick={save} disabled={!!busy || !!saved}>
                {saved ? "Saved to History" : "Save to History"}
              </Button>
              {saved && <span className="text-muted-foreground">{saved}</span>}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

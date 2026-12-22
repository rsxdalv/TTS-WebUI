// The server side of the Synth page (core/react_ui_backend/synth.go).

export type Soundfonts = {
  soundfonts: { name: string; size: number }[];
  default: { name: string; size: number; installed: boolean };
};

export type SynthMeta = { name: string; duration: number; sampleRate: number; params: Record<string, unknown> };

const MARKER = { "x-requested-with": "tts-webui" };

const request = async (path: string, init?: RequestInit): Promise<Response> => {
  const res = await fetch(`/api/synth${path}`, init);
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new Error(body?.error || `The server answered ${res.status}.`);
};

export const listSoundfonts = async (): Promise<Soundfonts> => (await request("/soundfonts")).json();

export const downloadDefaultSoundfont = async (): Promise<void> => {
  await request("/soundfonts/default", { method: "POST", headers: MARKER });
};

export const readSoundfont = async (name: string): Promise<ArrayBuffer> =>
  (await request(`/soundfonts/${encodeURIComponent(name)}`)).arrayBuffer();

/** "meta" goes first: the server streams the WAV straight into the History folder it names. */
export const saveToHistory = async (wav: Blob, meta: SynthMeta): Promise<{ dir: string }> => {
  const data = new FormData();
  data.set("meta", JSON.stringify(meta));
  data.set("file", wav, "synth.wav");
  return (await request("/export", { method: "POST", headers: MARKER, body: data })).json();
};

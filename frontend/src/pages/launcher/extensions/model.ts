// What a list entry is, said the same way by every page that lists extensions.
import type { Tone } from "../../../components/kit";
import { audioCppModelHref, type AudioCppModel } from "../../../functions/audioCppModels";
import { enginePageHref } from "../../../functions/enginePath";
import { onnxEngineHref, onnxHref } from "../../../functions/onnxEngines";
import type { Ext, Requirement } from "./types";

export const isPlatformEntry = (e: Ext) => e.kind === "platform" || e.kind === "host";

/** On this computer: installed, or part of the app. */
export const isInstalled = (e: Ext) => e.installed || e.builtin;

/** The order of the groups by what extensions run on; decorators are hooks, not a platform. */
export const GROUP_ORDER = ["Platforms", "Python", "ONNX", "audio.cpp", "Decorators"];

/** The group of an entry: the platform it runs on (its requires say: onnx, audiocpp; the rest is Python, in the main
 * environment or in an own venv), or Decorators. */
export function platformGroup(e: Pick<Ext, "kind" | "extension_class" | "requires">): string {
  if (e.kind === "decorator") return "Decorators";
  if (e.extension_class === "audiocpp" || e.requires.includes("audiocpp")) return "audio.cpp";
  if (e.requires.includes("onnx")) return "ONNX";
  return "Python";
}

/** The row of the platform the Python engines run on (uv, with its Python). */
export const PYTHON_PLATFORM = "uv";

/** An engine with a Python environment of its own. */
export const isPythonEngine = (e: Ext) => e.kind === "interface" && e.proxy === "native" && !e.builtin && platformGroup(e) === "Python";

/** What an extension does, in the order of the sidebar. */
export const CATEGORIES = [
  { id: "text-to-speech", label: "Text to speech" },
  { id: "speech-to-text", label: "Speech to text" },
  { id: "audio-music-generation", label: "Audio and music" },
  { id: "audio-conversion", label: "Audio conversion" },
  { id: "conversational-ai", label: "Conversational AI" },
  { id: "tools", label: "Tools" },
  { id: "decorators", label: "Decorators" },
  { id: "platforms", label: "Platforms" },
  { id: "other", label: "Other" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];

const AUDIOCPP_TASK: Record<string, CategoryId> = {
  tts: "text-to-speech",
  asr: "speech-to-text",
  music: "audio-music-generation",
  sfx: "audio-music-generation",
  vc: "audio-conversion",
  sep: "audio-conversion",
};

const audioCppModelOf = (e: Ext, audioCpp: (AudioCppModel & { package?: string })[] | null | undefined) =>
  audioCpp?.find((m) => m.package === e.package_name);

/** What an entry does. An audio.cpp model's own list says (pass it in); an ONNX searcher model's shape says. */
export function categoryOf(e: Ext, audioCpp?: AudioCppModel[] | null): CategoryId {
  if (isPlatformEntry(e)) return "platforms";
  if (e.kind === "decorator") return "decorators";
  if (e.onnx_model) {
    const shape = e.onnx_model.shape ?? "speech";
    return shape === "speech" ? "text-to-speech" : shape === "process" ? "audio-conversion" : "speech-to-text";
  }
  if (e.extension_class === "audiocpp") {
    const m = audioCppModelOf(e, audioCpp);
    return m ? (AUDIOCPP_TASK[m.task || "tts"] ?? "other") : "other";
  }
  if (e.extension_class === "outputs" || e.extension_class === "tutorials" || e.extension_class === "settings" || e.extension_class === "extensions")
    return "tools";
  return CATEGORIES.find((c) => c.id === e.extension_class)?.id ?? "other";
}

export const categoryLabel = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!.label;

/** Where an installed entry is used; "" when it has no page of its own. */
export function openHref(e: Ext, audioCpp?: AudioCppModel[] | null): string {
  if (!isInstalled(e) || isPlatformEntry(e) || e.kind === "decorator") return "";
  if (e.onnx_model) return onnxHref(e.onnx_model);
  if (platformGroup(e) === "audio.cpp") {
    const m = audioCppModelOf(e, audioCpp);
    return m ? audioCppModelHref(m.id, m.task) : "";
  }
  if (platformGroup(e) === "ONNX") return onnxEngineHref(e.package_name);
  return e.proxy === "native" ? enginePageHref(e.package_name) : "";
}

export function statusOf(e: Ext): { label: string; tone: Tone } {
  if (e.builtin) return { label: "Built-in", tone: "info" };
  if (!e.installed) return { label: "Not installed", tone: "neutral" };
  return e.disabled ? { label: "Disabled", tone: "warning" } : { label: "Installed", tone: "success" };
}

/** The first requirement that installing this entry cannot satisfy: a platform that is not there and cannot be
 * installed from here. A platform that can be installed (uv) is installed first. */
export function blocker(e: Ext): Requirement | undefined {
  return e.requirements_state.find((r) => r.state === "missing" && !r.installable && !(r.would ?? "").startsWith("would install"));
}

export function requirementText(r: Requirement): string {
  if (r.state === "ready") return `${r.name} (${r.via})`;
  return `${r.name}: ${r.would ?? "missing"}`;
}

/** The search box of a listing: name, package and description. */
export const matchesText = (e: Ext, query: string) => {
  const q = query.trim().toLowerCase();
  return !q || `${e.name} ${e.package_name} ${e.description}`.toLowerCase().includes(q);
};

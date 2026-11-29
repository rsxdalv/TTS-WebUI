/**
 * `@tts-webui/host`: what an add-on module imports from the app.
 *
 * There is no designed API here on purpose. An add-on is built against one
 * build of the host (like a game mod), so it may import the host's own
 * components, hooks and helpers directly. This file is only the list of what
 * is reachable under the name `@tts-webui/host`; add a line to open another
 * module up. Anything under src/ the add-on needs but is not listed here can be
 * added without touching the module's contract, because the contract is the
 * build id (HOST_BUILD), not these names.
 *
 * In the app the page's import map points `@tts-webui/host` at this module's
 * built file (/_host/sdk.js), so the add-on and the app share one instance of
 * every store, context and component.
 */

// Contract and registry
export { HOST_API, HOST_BUILD, useExtState } from "./registry";
export type { HostApi, ExtPage } from "./registry";

// Page frame and navigation
export { Template } from "../components/Template";
export { default as Link } from "../shims/link";
export { default as Head } from "../shims/head";

// The UI kit
export * from "../components/ui/button";
export * from "../components/ui/card";
export * from "../components/ui/input";
export * from "../components/ui/label";
export * from "../components/ui/select";
export * from "../components/ui/switch";
export * from "../components/ui/tabs";
export * from "../components/ui/textarea";
export * from "../components/ui/dialog";
export * from "../components/ui/badge";
export * from "../components/ui/separator";
export { cn } from "../lib/utils";

// The generation page parts
export { ParameterSlider } from "../components/GenericSlider";
export { PromptTextArea } from "../components/PromptTextArea";
export { SeedInput } from "../components/SeedInput";
export { AudioInput, AudioOutput } from "../components/AudioComponents";
export { GenerationHistory, GenerationHistorySimple } from "../components/GenerationHistory";
export { HyperParameters } from "../components/HyperParameters";

// State, history and helpers
export { default as useLocalStorage } from "../hooks/useLocalStorage";
export { useHistory } from "../hooks/useHistory";
export { parseFormChange } from "../data/parseFormChange";
export { useSeedHelper } from "../functions/results/useSeedHelper";
export { favorite } from "../functions/favorite";

// The app's own backend calls (same origin, same cookies)
export { goGetJson, goGetText, goSendJson, goDelete, errorText } from "../functions/goData";

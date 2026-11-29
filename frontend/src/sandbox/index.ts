/**
 * Lane B: sandboxed logic for extensions. An extension ships JavaScript that
 * the host runs where it can reach nothing but the host's own message port;
 * a page (lane A) then calls its functions and shows its state.
 *
 *   const box = await createSandbox({
 *     code,                                   // calls tts.define({ state, fns })
 *     permissions: ["audiocpp.models"],       // from the manifest, approved by the user
 *     capabilities: { "audiocpp.models": () => listModels() },
 *     spawn: iframeSpawner(),
 *     onState: (logic) => setLogicState(logic),
 *   });
 *   const out = await box.call("applyPreset", { name: "calm" });
 *
 * See ./protocol.ts for the wire format and ./srcdoc.ts for the sandbox policy.
 */
export { createSandbox } from "./host";
export type { Capability, PortLike, Sandbox, SandboxOptions, SandboxStatus, Spawned, Spawner } from "./host";
export { iframeSpawner } from "./iframe";
export { DEFAULT_LIMITS, PROTOCOL_VERSION, ProtocolError, parseGuestMessage, sanitizeJson } from "./protocol";
export type { GuestToHost, HostToGuest, Json, Limits } from "./protocol";
export { SANDBOX_CSP, SANDBOX_FLAGS, SANDBOX_SRCDOC } from "./srcdoc";

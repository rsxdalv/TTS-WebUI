// Pure helpers of the transport bar (unit 13): kept apart from Transport.tsx so they test without the library.

/** The highest master volume the bar offers (the contract: 0..1.5 linear). */
export const MASTER_MAX = 1.5;

/** Keep a volume inside 0..MASTER_MAX; anything that is not a number becomes 1 (unity). */
export function clampVolume(v: number): number {
  if (!Number.isFinite(v)) return 1;
  return Math.min(MASTER_MAX, Math.max(0, v));
}

/** "100%" for unity, "150%" at the top. */
export function formatVolume(v: number): string {
  return `${Math.round(clampVolume(v) * 100)}%`;
}

/** The modifier key's name in a tooltip: Cmd on Apple platforms, Ctrl elsewhere. */
export function modifierName(platform: string): "Cmd" | "Ctrl" {
  return /mac|iphone|ipad/i.test(platform) ? "Cmd" : "Ctrl";
}

/** The keyboard shortcuts of the library's KeyboardShortcuts (playback, undo), as tooltip suffixes. */
export function shortcutTitles(platform: string) {
  const mod = modifierName(platform);
  return {
    rewind: "Go to start (0)",
    play: "Play (Space)",
    pause: "Pause (Space)",
    stop: "Stop (Esc)",
    undo: `Undo (${mod}+Z)`,
    redo: `Redo (${mod}+Shift+Z)`,
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
  } as const;
}

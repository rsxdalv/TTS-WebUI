/**
 * What changed in each release, newest first. One entry per version of
 * frontend/package.json ("version"): on a release, bump that version and put
 * its entry on top. The notice for the running version is shown once
 * (documentation/core-rewrite/NOTICES.md, "Changelog notices").
 *
 * Write what a person using the app sees, one short line each.
 */
export type ChangeKind = "security" | "new" | "changed" | "fixed";

export type ChangeItem = { kind: ChangeKind; text: string };

export type ChangelogEntry = {
  /** The version of frontend/package.json this entry belongs to. */
  version: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  items: ChangeItem[];
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "0.4.0",
    date: "2026-12-01",
    title: "Engine pages, runtime badges and sandboxed Gradio HTML",
    items: [
      {
        kind: "security",
        text: "The Mirror and Lite views draw Gradio HTML in a sandboxed frame with no network access.",
      },
      {
        kind: "new",
        text: "Kokoro, MMS, Maha TTS, VALL-E X, Stable Audio, Chatterbox, ACE-Step, Demucs, RVC and Vocos have a React page in their engine page's Bundled view.",
      },
      {
        kind: "new",
        text: "Musicgen and MAGNeT are two extensions, each its own process with its own page. Older generations still open their page.",
      },
      {
        kind: "changed",
        text: "The menu shows the runtime (uv, ONNX, audio.cpp) as a badge, and the builds of one model family share one entry.",
      },
      {
        kind: "changed",
        text: "The Custom view is gone. A page that used it opens in Lite.",
      },
      {
        kind: "fixed",
        text: "The engine page no longer stops with \"Maximum update depth exceeded\".",
      },
    ],
  },
];

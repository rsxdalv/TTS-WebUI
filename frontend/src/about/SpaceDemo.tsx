import React, { useState } from "react";
import type { AboutEmbed } from "./schema";

/**
 * What a Gradio page needs and no more: its scripts, its own origin (its requests and storage; it is another site than
 * the app, so this opens nothing of ours), forms, and saving the audio it made. No popups, no moving the app away.
 */
export const SPACE_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-downloads";

/**
 * A Hugging Face Space in a frame. Nothing is asked of Hugging Face until the button: the frame does not exist before.
 */
export const SpaceDemo = ({ embed }: { embed: AboutEmbed }) => {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="font-semibold leading-tight">{embed.label}</span>
          <span className="text-sm text-muted-foreground">
            This demo runs on Hugging Face, not on your computer. What you type or upload in it is sent there.
          </span>
        </div>
        <button
          type="button"
          className="shrink-0 rounded-md border bg-background px-3 py-1.5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          onClick={() => setShown(!shown)}
        >
          {shown ? "Close demo" : "Load demo here"}
        </button>
      </div>
      {shown && (
        <iframe
          src={embed.src}
          title={embed.label}
          sandbox={SPACE_SANDBOX}
          referrerPolicy="no-referrer"
          className="w-full rounded-lg border bg-white"
          style={{ height: "70vh", minHeight: 480 }}
        />
      )}
    </div>
  );
};

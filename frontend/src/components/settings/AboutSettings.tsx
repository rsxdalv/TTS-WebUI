import React from "react";
import { ExternalLinkIcon, GithubIcon, MessageSquareIcon } from "lucide-react";

const LINKS = [
  {
    href: "https://github.com/rsxdalv/tts-webui",
    title: "GitHub",
    text: "Source code, releases and issues.",
    icon: GithubIcon,
  },
  {
    href: "https://forms.gle/2L62owhBsGFzdFBC8",
    title: "Feedback / Bug reports",
    text: "Tell us what is broken or missing.",
    icon: MessageSquareIcon,
  },
] as const;

/** Links to the project: where the code lives and where to send feedback. */
export const AboutSettings = () => (
  <div className="flex w-full max-w-2xl flex-col gap-4">
    <div>
      <h2 className="text-lg font-semibold">About</h2>
      <p className="text-sm text-muted-foreground">TTS WebUI: text-to-speech and audio models in one place.</p>
    </div>
    <div className="flex flex-col gap-2">
      {LINKS.map(({ href, title, text, icon: Icon }) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noreferrer"
          className="flex items-start gap-3 rounded-md border bg-card p-3 hover:bg-gray-50 dark:hover:bg-gray-800/60"
        >
          <Icon className="mt-0.5 h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{title}</span>
            <span className="block text-sm text-muted-foreground">{text}</span>
          </span>
          <ExternalLinkIcon className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
        </a>
      ))}
    </div>
  </div>
);

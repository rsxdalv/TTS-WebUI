import React from "react";
import Link from "@/shims/link";
import { ArrowRightIcon, GithubIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { isGradioPath, useGradioAvailable } from "../functions/hostStatus";

/** One model: what it is, whether it is installed, a button to open it and a GitHub icon. */
export const ProjectCard = ({
  title,
  description,
  href,
  projectLink,
  target,
  tags,
  installed = null,
}: {
  title: string;
  description: string;
  href: string;
  projectLink?: string;
  target?: string;
  tags?: string[];
  /** Whether the model's extension is installed; null when not known (no badge). */
  installed?: boolean | null;
}) => {
  const gradioAvailable = useGradioAvailable();
  const needsHost = !gradioAvailable && isGradioPath(href);
  return (
    <div
      data-card
      className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-shadow hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-semibold leading-tight">{title}</h3>
        {installed !== null && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span
              aria-hidden
              className={cn("h-2 w-2 rounded-full", installed ? "bg-green-500" : "bg-gray-400")}
            />
            {installed ? "Installed" : "Not installed"}
          </span>
        )}
      </div>
      <p className="flex-1 text-sm text-muted-foreground">{description}</p>
      {!!tags?.length && (
        <ul className="flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <li key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {t}
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2 pt-1">
        {needsHost ? (
          <span className="flex-1 py-2 text-sm text-muted-foreground">Needs the Gradio host</span>
        ) : (
          <Link
            href={href}
            target={target}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Open <ArrowRightIcon className="h-4 w-4" />
          </Link>
        )}
        {projectLink && (
          <a
            href={projectLink}
            target="_blank"
            rel="noreferrer"
            aria-label={`${title} on GitHub`}
            title="GitHub"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <GithubIcon className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
};

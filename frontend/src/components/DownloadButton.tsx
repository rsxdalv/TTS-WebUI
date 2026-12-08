import React from "react";
import { Button } from "./ui/button";

const audioExtension = /\.(wav|mp3|flac|ogg|opus|m4a|aac|webm|pcm)$/i;

const extensionByType: Record<string, string> = {
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
  "audio/ogg": "ogg",
  "audio/opus": "opus",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/webm": "webm",
  "audio/pcm": "pcm",
};

const lastPart = (path: string) => path.split(/[\\/]/).pop() ?? "";

/** The clip's own file name, from the path or from a query value holding one. */
const nameInUrl = (url: string) => {
  if (/^(blob|data):/i.test(url)) return "";
  try {
    const parsed = new URL(url, "http://local/");
    const fromPath = lastPart(decodeURIComponent(parsed.pathname));
    // Gradio serves files as /gradio_api/file=<path>.
    if (audioExtension.test(fromPath)) return fromPath.replace(/^file=/, "");
    for (const value of Array.from(parsed.searchParams.values())) {
      if (audioExtension.test(value)) return lastPart(value);
    }
  } catch {
    // Not a URL we can read: fall through.
  }
  return "";
};

export const downloadFileName = (url: string, name?: string) => {
  const own = nameInUrl(url);
  if (!name) return own || "audio";
  if (audioExtension.test(name)) return name;
  return name + (own.match(audioExtension)?.[0] ?? "");
};

const save = (href: string, fileName: string) => {
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
};

export const DownloadButton = ({
  url,
  name,
}: {
  url?: string;
  name?: string;
}) => {
  const fileName = url ? downloadFileName(url, name) : undefined;

  // The browser saves same-origin links under `download` by itself. Anything
  // else (another origin, or a name still missing its extension) is fetched.
  const onClick = async (event: React.MouseEvent) => {
    if (!url || !fileName) return;
    const sameOrigin =
      /^(blob|data):/i.test(url) ||
      new URL(url, window.location.href).origin === window.location.origin;
    if (sameOrigin && audioExtension.test(fileName)) return;
    event.preventDefault();
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const extension = audioExtension.test(fileName)
        ? undefined
        : extensionByType[blob.type.split(";")[0]];
      const blobUrl = URL.createObjectURL(blob);
      save(blobUrl, extension ? `${fileName}.${extension}` : fileName);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
    } catch (e) {
      console.error("Download failed", e);
      save(url, fileName);
    }
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      asChild
      className="shrink-0 h-8 w-8"
    >
      <a
        className="cursor-pointer"
        href={url}
        download={fileName}
        onClick={onClick}
        aria-label="Download"
        title="Download"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="w-5 h-5"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M12 2.25a.75.75 0 0 1 .75.75v11.69l3.22-3.22a.75.75 0 1 1 1.06 1.06l-4.5 4.5a.75.75 0 0 1-1.06 0l-4.5-4.5a.75.75 0 1 1 1.06-1.06l3.22 3.22V3a.75.75 0 0 1 .75-.75Zm-9 13.5a.75.75 0 0 1 .75.75v2.25a1.5 1.5 0 0 0 1.5 1.5h13.5a1.5 1.5 0 0 0 1.5-1.5V16.5a.75.75 0 0 1 1.5 0v2.25a3 3 0 0 1-3 3H5.25a3 3 0 0 1-3-3V16.5a.75.75 0 0 1 .75-.75Z"
            clipRule="evenodd"
          />
        </svg>
      </a>
    </Button>
  );
};
